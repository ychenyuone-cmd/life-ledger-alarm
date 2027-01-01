"""LifeLedger Alarm MCP Server：让 AI Agent 直接读写生活时间轴、记账、食材库与科学营养搭配。"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Literal, Optional

from mcp.server.fastmcp import FastMCP

from db import get_conn, init_db
from nutrition import recommend_meals

init_db()

mcp = FastMCP("life-ledger-alarm")


def _now_str() -> str:
    return datetime.now().strftime("%Y-%m-%dT%H:%M:%S")


def _today_str() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def _normalize_dt(raw: str) -> str:
    cleaned = raw.strip().replace(" ", "T")
    for fmt in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d"):
        try:
            return datetime.strptime(cleaned, fmt).strftime("%Y-%m-%dT%H:%M:%S")
        except ValueError:
            continue
    return datetime.fromisoformat(cleaned).strftime("%Y-%m-%dT%H:%M:%S")


@mcp.tool()
def add_transaction(
    amount: float,
    category: str,
    tx_type: Literal["expense", "income"] = "expense",
    note: str = "",
    account: str = "默认账户",
    tx_time: Optional[str] = None,
) -> dict:
    """记录一笔支出或收入。"""
    if amount <= 0:
        raise ValueError("金额必须大于 0")
    normalized_time = _normalize_dt(tx_time) if tx_time else _now_str()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO transactions (tx_type, amount, category, account, note, tx_time)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (tx_type, round(amount, 2), category.strip(), account.strip(), note.strip(), normalized_time),
        )
        row = conn.execute("SELECT * FROM transactions WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)


@mcp.tool()
def get_ledger_summary(month: Optional[str] = None) -> dict:
    """查询指定月份的收支汇总、分类统计与预算剩余。"""
    target_month = month or datetime.now().strftime("%Y-%m")
    with get_conn() as conn:
        totals = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN tx_type = 'expense' THEN amount ELSE 0 END), 0) AS total_expense,
                COALESCE(SUM(CASE WHEN tx_type = 'income' THEN amount ELSE 0 END), 0) AS total_income,
                COUNT(*) AS tx_count
            FROM transactions
            WHERE substr(tx_time, 1, 7) = ?
            """,
            (target_month,),
        ).fetchone()
        categories = conn.execute(
            """
            SELECT category, tx_type, ROUND(SUM(amount), 2) AS total
            FROM transactions
            WHERE substr(tx_time, 1, 7) = ?
            GROUP BY category, tx_type
            ORDER BY total DESC
            """,
            (target_month,),
        ).fetchall()
        budget_row = conn.execute(
            "SELECT limit_amount FROM budgets WHERE month = ?", (target_month,)
        ).fetchone()

    expense = round(float(totals["total_expense"]), 2)
    income = round(float(totals["total_income"]), 2)
    budget = float(budget_row["limit_amount"]) if budget_row else None
    return {
        "month": target_month,
        "total_expense": expense,
        "total_income": income,
        "balance": round(income - expense, 2),
        "tx_count": int(totals["tx_count"]),
        "budget_limit": budget,
        "budget_remaining": round(budget - expense, 2) if budget is not None else None,
        "categories": [dict(r) for r in categories],
    }


@mcp.tool()
def add_alarm(
    title: str,
    remind_at: str,
    task_type: Literal["general", "grocery", "meal", "bill"] = "general",
    description: str = "",
    snooze_minutes: int = 10,
    repeat_rule: Literal["none", "daily", "weekly", "monthly"] = "none",
    amount: Optional[float] = None,
    tx_type: Optional[Literal["expense", "income"]] = None,
    category: Optional[str] = None,
) -> dict:
    """创建一个生活流强提醒日程。

    Args:
        title: 日程标题，如“去买菜”“吃午饭”“还信用卡”
        remind_at: 提醒时间（YYYY-MM-DD HH:MM）
        task_type: 场景类型：grocery(买菜完成可记账入库)、meal(吃饭同步科学营养菜单)、bill(账单)、general(日常)
        description: 补充说明
        snooze_minutes: 推迟分钟数，默认 10
        repeat_rule: 重复周期
        amount: 可选预设金额
    """
    normalized_at = _normalize_dt(remind_at)
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO alarms
                (title, description, task_type, remind_at, snooze_minutes, repeat_rule, amount, tx_type, category)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                title.strip(),
                description.strip(),
                task_type,
                normalized_at,
                snooze_minutes,
                repeat_rule,
                round(amount, 2) if amount is not None else None,
                tx_type,
                category.strip() if category else None,
            ),
        )
        row = conn.execute("SELECT * FROM alarms WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)


@mcp.tool()
def list_pending_alarms(due_only: bool = False) -> list[dict]:
    """查看尚未完成的日程闹铃。"""
    sql = "SELECT * FROM alarms WHERE status IN ('pending', 'snoozed')"
    params: list[object] = []
    if due_only:
        sql += " AND remind_at <= ?"
        params.append(_now_str())
    sql += " ORDER BY remind_at ASC"
    with get_conn() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [dict(r) for r in rows]


@mcp.tool()
def complete_grocery_alarm(
    alarm_id: int,
    amount: float,
    grocery_items: list[str],
    note: str = "",
) -> dict:
    """完成买菜日程并同步记账与食材入库。"""
    now = _now_str()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM alarms WHERE id = ?", (alarm_id,)).fetchone()
        if not row:
            raise ValueError(f"闹铃 ID={alarm_id} 不存在")
        conn.execute(
            "UPDATE alarms SET status = 'done', completed_at = ?, updated_at = ? WHERE id = ?",
            (now, now, alarm_id),
        )
        if amount > 0:
            conn.execute(
                """
                INSERT INTO transactions (tx_type, amount, category, account, note, tx_time, linked_alarm_id)
                VALUES ('expense', ?, '买菜', '默认账户', ?, ?, ?)
                """,
                (round(amount, 2), note or ", ".join(grocery_items), now, alarm_id),
            )
        for item in grocery_items:
            if item.strip():
                conn.execute(
                    "INSERT INTO pantry_items (name, category, quantity, in_stock, purchased_at) VALUES (?, '买菜入库', '1份', 1, ?)",
                    (item.strip(), now),
                )
        updated = conn.execute("SELECT * FROM alarms WHERE id = ?", (alarm_id,)).fetchone()
    return dict(updated)


@mcp.tool()
def get_nutrition_and_menu_plan() -> dict:
    """获取今日已摄入营养统计、冰箱现有食材以及科学菜单推荐（自己做/外卖）。"""
    today = _today_str()
    with get_conn() as conn:
        totals_row = conn.execute(
            """
            SELECT
                COALESCE(SUM(calories), 0) AS calories,
                COALESCE(SUM(protein_g), 0) AS protein_g,
                COALESCE(SUM(carbs_g), 0) AS carbs_g,
                COALESCE(SUM(fat_g), 0) AS fat_g,
                COALESCE(SUM(veggies_g), 0) AS veggies_g
            FROM meal_logs
            WHERE substr(logged_at, 1, 10) = ?
            """,
            (today,),
        ).fetchone()
        pantry_rows = conn.execute(
            "SELECT name FROM pantry_items WHERE in_stock = 1 ORDER BY id DESC"
        ).fetchall()

    totals = {
        "calories": int(totals_row["calories"]),
        "protein_g": round(float(totals_row["protein_g"]), 1),
        "carbs_g": round(float(totals_row["carbs_g"]), 1),
        "fat_g": round(float(totals_row["fat_g"]), 1),
        "veggies_g": round(float(totals_row["veggies_g"]), 1),
    }
    pantry_names = [r["name"] for r in pantry_rows]
    return {
        "today_totals": totals,
        "pantry_items": pantry_names,
        "recommendations": recommend_meals(totals, pantry_names),
    }


@mcp.tool()
def snooze_alarm(alarm_id: int, minutes: Optional[int] = None) -> dict:
    """推迟指定 ID 的日程提醒。"""
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM alarms WHERE id = ?", (alarm_id,)).fetchone()
        if not row:
            raise ValueError(f"闹铃 ID={alarm_id} 不存在")
        alarm = dict(row)
        delay = minutes if minutes is not None else int(alarm["snooze_minutes"])
        new_time = (datetime.now() + timedelta(minutes=delay)).strftime("%Y-%m-%dT%H:%M:%S")
        conn.execute(
            """
            UPDATE alarms
            SET status = 'snoozed', remind_at = ?, remind_count = remind_count + 1, updated_at = ?
            WHERE id = ?
            """,
            (new_time, _now_str(), alarm_id),
        )
        updated = conn.execute("SELECT * FROM alarms WHERE id = ?", (alarm_id,)).fetchone()
    return dict(updated)


if __name__ == "__main__":
    mcp.run()
