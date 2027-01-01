"""记账 + 强提醒生活流 + 科学营养搭配后端服务（FastAPI）。"""

from __future__ import annotations

import json
import re
import socket
from datetime import datetime, timedelta
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from db import get_conn, init_db
from nutrition import (
    calc_personal_targets,
    estimate_shelf_life_days,
    recommend_meals,
)

app = FastAPI(
    title="LifeLedger Alarm API",
    description="个人生活时间轴、场景化记账、强提醒闹铃与科学营养搭配服务",
    version="2.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    init_db()


# ---------- 数据模型 ----------


class TransactionCreate(BaseModel):
    tx_type: Literal["expense", "income"] = "expense"
    amount: float = Field(..., gt=0)
    category: str = Field(..., min_length=1, max_length=32)
    account: str = Field(default="微信", max_length=32)
    note: str = Field(default="", max_length=200)
    tx_time: Optional[str] = None
    linked_alarm_id: Optional[int] = None
    counterparty: str = Field(default="", max_length=64)
    settlement_status: Literal["settled", "receivable", "payable"] = "settled"
    related_title: str = Field(default="", max_length=120)


class TransactionUpdate(BaseModel):
    tx_type: Optional[Literal["expense", "income"]] = None
    amount: Optional[float] = Field(default=None, gt=0)
    category: Optional[str] = Field(default=None, min_length=1, max_length=32)
    account: Optional[str] = Field(default=None, max_length=32)
    note: Optional[str] = Field(default=None, max_length=200)
    counterparty: Optional[str] = Field(default=None, max_length=64)
    settlement_status: Optional[Literal["settled", "receivable", "payable"]] = None
    related_title: Optional[str] = Field(default=None, max_length=120)


class SyncSnapshotPayload(BaseModel):
    payload_json: str = Field(..., min_length=2)


class QuickTextTx(BaseModel):
    """自然语言一句话快记请求。"""

    text: str = Field(..., min_length=1, max_length=200)


class AutoIngestPayload(BaseModel):
    """手机支付通知/短信自动记账请求。"""

    raw_text: str = Field(..., min_length=2, max_length=500)
    source: str = Field(default="auto", description="wechat / alipay / samsung / bank / auto")
    auto_complete_task: bool = Field(
        default=False, description="若匹配到当前进行中的买菜/吃饭/账单任务，是否顺便标记完成"
    )


class AlarmCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=100)
    description: str = Field(default="", max_length=500)
    task_type: Literal["general", "grocery", "meal", "bill"] = "general"
    remind_at: str
    snooze_minutes: int = Field(default=10, ge=1, le=1440)
    repeat_rule: Literal["none", "daily", "weekly", "monthly"] = "none"
    amount: Optional[float] = Field(default=None, gt=0)
    tx_type: Optional[Literal["expense", "income"]] = None
    category: Optional[str] = None


class AlarmCompletePayload(BaseModel):
    amount: Optional[float] = Field(default=None, gt=0)
    category: Optional[str] = None
    account: Optional[str] = None
    note: Optional[str] = None
    grocery_items: Optional[list[str]] = None
    meal_slot: Optional[str] = None
    meal_mode: Optional[Literal["home", "takeout", "dineout"]] = None
    dish_name: Optional[str] = None
    calories: Optional[int] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    veggies_g: Optional[float] = None


class AlarmSnooze(BaseModel):
    minutes: Optional[int] = Field(default=None, ge=1, le=1440)


class BudgetSet(BaseModel):
    month: Optional[str] = None
    limit_amount: float = Field(..., ge=0)


class PantryCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=50)
    category: str = Field(default="蔬菜", max_length=20)
    quantity: str = Field(default="1份", max_length=20)


class MealLogCreate(BaseModel):
    meal_slot: str = Field(default="午餐", max_length=20)
    mode: Literal["home", "takeout", "dineout"] = "home"
    dish_name: str = Field(..., min_length=1, max_length=120)
    calories: int = Field(default=550, ge=0)
    protein_g: float = Field(default=25, ge=0)
    carbs_g: float = Field(default=60, ge=0)
    fat_g: float = Field(default=15, ge=0)
    veggies_g: float = Field(default=180, ge=0)
    cost: float = Field(default=0, ge=0)


class ProfileUpdate(BaseModel):
    height_cm: float = Field(..., ge=100, le=240)
    weight_kg: float = Field(..., ge=30, le=200)
    age: int = Field(..., ge=10, le=110)
    gender: Literal["male", "female"] = "male"
    goal: Literal["lose", "maintain", "gain"] = "maintain"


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
    try:
        return datetime.fromisoformat(cleaned).strftime("%Y-%m-%dT%H:%M:%S")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"无效的时间格式: {raw}") from exc


def _next_repeat_time(current_iso: str, rule: str) -> str:
    dt = datetime.strptime(current_iso, "%Y-%m-%dT%H:%M:%S")
    if rule == "daily":
        return (dt + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%S")
    if rule == "weekly":
        return (dt + timedelta(weeks=1)).strftime("%Y-%m-%dT%H:%M:%S")
    if rule == "monthly":
        year = dt.year + (dt.month // 12)
        month = (dt.month % 12) + 1
        for day in range(dt.day, 27, -1):
            try:
                return dt.replace(year=year, month=month, day=day).strftime("%Y-%m-%dT%H:%M:%S")
            except ValueError:
                continue
        return dt.replace(year=year, month=month, day=28).strftime("%Y-%m-%dT%H:%M:%S")
    return current_iso


def _parse_quick_tx(text: str) -> dict:
    """从自然语言提取金额、收支类型、分类与账户。"""
    m = re.search(r"(\d+(?:\.\d{1,2})?)", text)
    if not m:
        raise HTTPException(status_code=400, detail="未能识别金额，例如：午饭花了28微信付")
    amount = float(m.group(1))
    if amount <= 0:
        raise HTTPException(status_code=400, detail="金额必须大于 0")

    tx_type: Literal["expense", "income"] = (
        "income"
        if any(k in text for k in ("工资", "收入", "报销", "发钱", "赚了", "收款", "奖金", "跑单", "代销", "代发", "利润", "佣金"))
        and not any(k in text for k in ("加油", "充电", "花了", "支出", "成本", "买"))
        else "expense"
    )

    account = "微信"
    if "支付宝" in text:
        account = "支付宝"
    elif "信用卡" in text or "花呗" in text:
        account = "信用卡"
    elif "银行卡" in text or "储蓄卡" in text:
        account = "银行卡"

    category = "其他"
    if tx_type == "income":
        for k, cat in (
            ("跑单", "跑单收入"),
            ("代销", "特产代销"),
            ("特产", "特产代销"),
            ("代发", "特产代销"),
            ("工资", "工资"),
            ("报销", "报销"),
            ("奖金", "奖金"),
            ("理财", "理财"),
        ):
            if k in text:
                category = cat
                break
    else:
        for k, cat in (
            ("加油", "跑单成本"),
            ("充电", "跑单成本"),
            ("保养", "跑单成本"),
            ("买菜", "买菜"),
            ("菜市场", "买菜"),
            ("生鲜", "买菜"),
            ("饭", "餐饮"),
            ("外卖", "餐饮"),
            ("奶茶", "餐饮"),
            ("咖啡", "餐饮"),
            ("吃", "餐饮"),
            ("打车", "交通"),
            ("地铁", "交通"),
            ("公交", "交通"),
            ("加油", "交通"),
            ("房租", "住房"),
            ("水电", "住房"),
            ("还款", "还款"),
            ("电影", "娱乐"),
            ("买", "购物"),
        ):
            if k in text:
                category = cat
                break

    return {
        "tx_type": tx_type,
        "amount": round(amount, 2),
        "category": category,
        "account": account,
        "note": text.strip(),
    }


def _get_lan_ips() -> list[str]:
    ips: list[str] = []
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = str(info[4][0])
            if ip and not ip.startswith("127.") and ip not in ips:
                ips.append(ip)
    except Exception:
        pass
    return ips


@app.get("/api/health")
def health_check() -> dict:
    return {"status": "ok", "version": "2.3.0", "time": _now_str(), "lan_ips": _get_lan_ips()}


@app.post("/api/sync/snapshot")
def upload_sync_snapshot(payload: SyncSnapshotPayload) -> dict:
    """接收并持久化手机/电脑全量 JSON 快照（含往来信息、历史设置与已沉淀个人习惯库）。"""
    try:
        parsed = json.loads(payload.payload_json)
        if not isinstance(parsed, dict):
            raise ValueError("快照根结构必须是 JSON 对象")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"无效的快照 JSON: {exc}") from exc

    now = _now_str()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO local_snapshots (id, payload_json, updated_at)
            VALUES (1, ?, ?)
            """,
            (payload.payload_json, now),
        )
    return {"ok": True, "updated_at": now}


@app.get("/api/sync/snapshot")
def get_sync_snapshot() -> dict:
    """读取电脑本地端最新保存的同步快照。"""
    with get_conn() as conn:
        row = conn.execute("SELECT payload_json, updated_at FROM local_snapshots WHERE id = 1").fetchone()
    if not row:
        return {"ok": False, "payload_json": "", "message": "电脑端暂无同步快照"}
    return {"ok": True, "payload_json": row["payload_json"], "updated_at": row["updated_at"]}


# ---------- 记账接口 ----------


@app.post("/api/transactions")
def create_transaction(payload: TransactionCreate) -> dict:
    tx_time = _normalize_dt(payload.tx_time) if payload.tx_time else _now_str()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO transactions
                (tx_type, amount, category, account, note, tx_time, linked_alarm_id, counterparty, settlement_status, related_title)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.tx_type,
                round(payload.amount, 2),
                payload.category.strip(),
                payload.account.strip(),
                payload.note.strip(),
                tx_time,
                payload.linked_alarm_id,
                payload.counterparty.strip(),
                payload.settlement_status,
                payload.related_title.strip(),
            ),
        )
        row = conn.execute("SELECT * FROM transactions WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)


@app.patch("/api/transactions/{tx_id}")
def update_transaction(tx_id: int, payload: TransactionUpdate) -> dict:
    """更新单笔账单的分类、往来对象、关联日程或结清状态。"""
    updates: list[str] = []
    params: list[object] = []
    if payload.tx_type is not None:
        updates.append("tx_type = ?")
        params.append(payload.tx_type)
    if payload.amount is not None:
        updates.append("amount = ?")
        params.append(round(payload.amount, 2))
    if payload.category is not None:
        updates.append("category = ?")
        params.append(payload.category.strip())
    if payload.account is not None:
        updates.append("account = ?")
        params.append(payload.account.strip())
    if payload.note is not None:
        updates.append("note = ?")
        params.append(payload.note.strip())
    if payload.counterparty is not None:
        updates.append("counterparty = ?")
        params.append(payload.counterparty.strip())
    if payload.settlement_status is not None:
        updates.append("settlement_status = ?")
        params.append(payload.settlement_status)
    if payload.related_title is not None:
        updates.append("related_title = ?")
        params.append(payload.related_title.strip())

    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM transactions WHERE id = ?", (tx_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="未找到该笔账单")
        if updates:
            params.append(tx_id)
            conn.execute(f"UPDATE transactions SET {', '.join(updates)} WHERE id = ?", params)
        row = conn.execute("SELECT * FROM transactions WHERE id = ?", (tx_id,)).fetchone()
    return dict(row)


@app.post("/api/transactions/quick")
def quick_create_transaction(payload: QuickTextTx) -> dict:
    """一句话自然语言智能记账。"""
    parsed = _parse_quick_tx(payload.text)
    now = _now_str()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO transactions (tx_type, amount, category, account, note, tx_time)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                parsed["tx_type"],
                parsed["amount"],
                parsed["category"],
                parsed["account"],
                parsed["note"],
                now,
            ),
        )
        row = conn.execute("SELECT * FROM transactions WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)


@app.post("/api/transactions/auto-ingest")
def auto_ingest_transaction(payload: AutoIngestPayload) -> dict:
    """接收手机支付通知/三星钱包/微信支付宝提醒，自动解析记账并归入当前任务。"""
    parsed = _parse_quick_tx(payload.raw_text)
    if payload.source == "alipay" or "支付宝" in payload.raw_text:
        parsed["account"] = "支付宝"
    elif payload.source == "wechat" or "微信" in payload.raw_text:
        parsed["account"] = "微信"
    elif payload.source == "samsung" or "三星" in payload.raw_text:
        parsed["account"] = "三星钱包"
    elif payload.source == "bank" or "银行" in payload.raw_text:
        parsed["account"] = "银行卡"

    # 若商户含生鲜/超市/菜场，优先归类为买菜
    if any(k in payload.raw_text for k in ("超市", "生鲜", "菜场", "菜市", "盒马", "叮咚", "朴朴")):
        parsed["category"] = "买菜"
    elif any(k in payload.raw_text for k in ("美团", "饿了么", "餐厅", "餐饮", "肯德基", "麦当劳", "瑞幸")):
        parsed["category"] = "餐饮"

    now_dt = datetime.now()
    now_str = now_dt.strftime("%Y-%m-%dT%H:%M:%S")
    win_start = (now_dt - timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%S")
    win_end = (now_dt + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%S")

    matched_alarm = None
    with get_conn() as conn:
        candidates = conn.execute(
            """
            SELECT * FROM alarms
            WHERE status IN ('pending', 'snoozed')
              AND remind_at BETWEEN ? AND ?
            ORDER BY remind_at ASC
            """,
            (win_start, win_end),
        ).fetchall()

        # 按消费分类优先匹配对应场景任务
        preferred_type = (
            "grocery"
            if parsed["category"] == "买菜"
            else ("meal" if parsed["category"] == "餐饮" else ("bill" if parsed["category"] == "还款" else None))
        )
        for c in candidates:
            if preferred_type and c["task_type"] == preferred_type:
                matched_alarm = dict(c)
                break
        if matched_alarm is None and candidates:
            matched_alarm = dict(candidates[0])

        linked_id = matched_alarm["id"] if matched_alarm else None
        cur = conn.execute(
            """
            INSERT INTO transactions
                (tx_type, amount, category, account, note, tx_time, linked_alarm_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                parsed["tx_type"],
                parsed["amount"],
                parsed["category"],
                parsed["account"],
                f"[自动捕获] {payload.raw_text.strip()}",
                now_str,
                linked_id,
            ),
        )
        tx_row = dict(conn.execute("SELECT * FROM transactions WHERE id = ?", (cur.lastrowid,)).fetchone())

        if matched_alarm and payload.auto_complete_task:
            conn.execute(
                "UPDATE alarms SET status = 'done', completed_at = ?, updated_at = ? WHERE id = ?",
                (now_str, now_str, matched_alarm["id"]),
            )
            matched_alarm["status"] = "done"

    return {
        "transaction": tx_row,
        "matched_alarm": matched_alarm,
    }


@app.get("/api/transactions")
def list_transactions(
    month: Optional[str] = Query(default=None),
    tx_type: Optional[Literal["expense", "income"]] = None,
    limit: int = Query(default=50, ge=1, le=500),
) -> list[dict]:
    sql = "SELECT * FROM transactions WHERE 1=1"
    params: list[object] = []
    if month:
        sql += " AND substr(tx_time, 1, 7) = ?"
        params.append(month)
    if tx_type:
        sql += " AND tx_type = ?"
        params.append(tx_type)
    sql += " ORDER BY tx_time DESC, id DESC LIMIT ?"
    params.append(limit)

    with get_conn() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [dict(r) for r in rows]


@app.delete("/api/transactions/{tx_id}")
def delete_transaction(tx_id: int) -> dict:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM transactions WHERE id = ?", (tx_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="记账记录不存在")
    return {"deleted": tx_id}


@app.get("/api/ledger/summary")
def ledger_summary(month: Optional[str] = Query(default=None)) -> dict:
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
        by_category = conn.execute(
            """
            SELECT category, tx_type, ROUND(SUM(amount), 2) AS total
            FROM transactions
            WHERE substr(tx_time, 1, 7) = ?
            GROUP BY category, tx_type
            ORDER BY total DESC
            """,
            (target_month,),
        ).fetchall()
        by_account = conn.execute(
            """
            SELECT account,
                ROUND(SUM(CASE WHEN tx_type = 'expense' THEN amount ELSE 0 END), 2) AS expense,
                ROUND(SUM(CASE WHEN tx_type = 'income' THEN amount ELSE 0 END), 2) AS income
            FROM transactions
            WHERE substr(tx_time, 1, 7) = ?
            GROUP BY account
            """,
            (target_month,),
        ).fetchall()
        budget_row = conn.execute(
            "SELECT limit_amount FROM budgets WHERE month = ?", (target_month,)
        ).fetchone()

    total_expense = round(float(totals["total_expense"]), 2)
    total_income = round(float(totals["total_income"]), 2)
    budget_limit = float(budget_row["limit_amount"]) if budget_row else None

    return {
        "month": target_month,
        "total_expense": total_expense,
        "total_income": total_income,
        "balance": round(total_income - total_expense, 2),
        "tx_count": int(totals["tx_count"]),
        "budget_limit": budget_limit,
        "budget_remaining": round(budget_limit - total_expense, 2)
        if budget_limit is not None
        else None,
        "categories": [dict(r) for r in by_category],
        "accounts": [dict(r) for r in by_account],
    }


@app.post("/api/ledger/budget")
def set_budget(payload: BudgetSet) -> dict:
    target_month = payload.month or datetime.now().strftime("%Y-%m")
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO budgets (month, limit_amount, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(month) DO UPDATE SET
                limit_amount = excluded.limit_amount,
                updated_at = excluded.updated_at
            """,
            (target_month, round(payload.limit_amount, 2), _now_str()),
        )
    return {"month": target_month, "limit_amount": round(payload.limit_amount, 2)}


# ---------- 日程闹铃 + 场景联动接口 ----------


@app.post("/api/alarms")
def create_alarm(payload: AlarmCreate) -> dict:
    remind_at = _normalize_dt(payload.remind_at)
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO alarms
                (title, description, task_type, remind_at, snooze_minutes, repeat_rule, amount, tx_type, category)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.title.strip(),
                payload.description.strip(),
                payload.task_type,
                remind_at,
                payload.snooze_minutes,
                payload.repeat_rule,
                round(payload.amount, 2) if payload.amount is not None else None,
                payload.tx_type,
                payload.category.strip() if payload.category else None,
            ),
        )
        row = conn.execute("SELECT * FROM alarms WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)


@app.get("/api/alarms")
def list_alarms(
    status: Optional[Literal["pending", "snoozed", "done"]] = None,
    due_only: bool = Query(default=False),
) -> list[dict]:
    sql = "SELECT * FROM alarms WHERE 1=1"
    params: list[object] = []
    if status:
        sql += " AND status = ?"
        params.append(status)
    if due_only:
        sql += " AND status IN ('pending', 'snoozed') AND remind_at <= ?"
        params.append(_now_str())
    sql += " ORDER BY CASE WHEN status = 'done' THEN 1 ELSE 0 END, remind_at ASC"

    with get_conn() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/alarms/{alarm_id}/complete")
def complete_alarm(alarm_id: int, payload: Optional[AlarmCompletePayload] = None) -> dict:
    """完成日程并执行场景联动：买菜入库记账 / 吃饭记录菜单并自动扣减冰箱食材。"""
    now = _now_str()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM alarms WHERE id = ?", (alarm_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="日程闹铃不存在")

        alarm = dict(row)
        conn.execute(
            "UPDATE alarms SET status = 'done', completed_at = ?, updated_at = ? WHERE id = ?",
            (now, now, alarm_id),
        )

        final_amount = payload.amount if payload and payload.amount is not None else alarm["amount"]
        created_tx = None
        if final_amount is not None and final_amount > 0:
            default_cat = (
                "买菜"
                if alarm["task_type"] == "grocery"
                else ("餐饮" if alarm["task_type"] == "meal" else "日程账单")
            )
            category = (
                payload.category.strip()
                if payload and payload.category
                else (alarm["category"] or default_cat)
            )
            account = payload.account.strip() if payload and payload.account else "微信"
            note = (
                payload.note.strip()
                if payload and payload.note
                else (
                    ", ".join(payload.grocery_items)
                    if payload and payload.grocery_items
                    else f"完成日程自动记账: {alarm['title']}"
                )
            )
            cur_tx = conn.execute(
                """
                INSERT INTO transactions
                    (tx_type, amount, category, account, note, tx_time, linked_alarm_id)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (alarm["tx_type"] or "expense", round(final_amount, 2), category, account, note, now, alarm_id),
            )
            created_tx = dict(
                conn.execute("SELECT * FROM transactions WHERE id = ?", (cur_tx.lastrowid,)).fetchone()
            )

        added_pantry: list[dict] = []
        if payload and payload.grocery_items:
            for item_name in payload.grocery_items:
                cleaned = item_name.strip()
                if not cleaned:
                    continue
                days = estimate_shelf_life_days(cleaned)
                exp = (datetime.now() + timedelta(days=days)).strftime("%Y-%m-%d")
                cur_p = conn.execute(
                    "INSERT INTO pantry_items (name, category, quantity, in_stock, purchased_at, expires_at) VALUES (?, '买菜入库', '1份', 1, ?, ?)",
                    (cleaned, now, exp),
                )
                added_pantry.append(
                    dict(conn.execute("SELECT * FROM pantry_items WHERE id = ?", (cur_p.lastrowid,)).fetchone())
                )

        created_meal = None
        consumed_pantry: list[str] = []
        if payload and payload.dish_name:
            cur_m = conn.execute(
                """
                INSERT INTO meal_logs
                    (meal_slot, mode, dish_name, calories, protein_g, carbs_g, fat_g, veggies_g, cost, logged_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.meal_slot or "正餐",
                    payload.meal_mode or "home",
                    payload.dish_name.strip(),
                    payload.calories or 550,
                    payload.protein_g or 28,
                    payload.carbs_g or 60,
                    payload.fat_g or 15,
                    payload.veggies_g or 200,
                    round(final_amount or 0, 2),
                    now,
                ),
            )
            created_meal = dict(
                conn.execute("SELECT * FROM meal_logs WHERE id = ?", (cur_m.lastrowid,)).fetchone()
            )

            # 如果是自己做，自动扣减冰箱里匹配的食材
            if (payload.meal_mode or "home") == "home":
                stock_rows = conn.execute(
                    "SELECT id, name FROM pantry_items WHERE in_stock = 1"
                ).fetchall()
                for sr in stock_rows:
                    if sr["name"] in payload.dish_name:
                        conn.execute("UPDATE pantry_items SET in_stock = 0 WHERE id = ?", (sr["id"],))
                        consumed_pantry.append(sr["name"])

        next_alarm = None
        if alarm["repeat_rule"] != "none":
            next_time = _next_repeat_time(alarm["remind_at"], alarm["repeat_rule"])
            cur_next = conn.execute(
                """
                INSERT INTO alarms
                    (title, description, task_type, remind_at, snooze_minutes, repeat_rule, amount, tx_type, category)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    alarm["title"],
                    alarm["description"],
                    alarm["task_type"],
                    next_time,
                    alarm["snooze_minutes"],
                    alarm["repeat_rule"],
                    alarm["amount"],
                    alarm["tx_type"],
                    alarm["category"],
                ),
            )
            next_alarm = dict(
                conn.execute("SELECT * FROM alarms WHERE id = ?", (cur_next.lastrowid,)).fetchone()
            )

        updated = dict(conn.execute("SELECT * FROM alarms WHERE id = ?", (alarm_id,)).fetchone())

    return {
        "alarm": updated,
        "auto_transaction": created_tx,
        "added_pantry": added_pantry,
        "consumed_pantry": consumed_pantry,
        "meal_log": created_meal,
        "next_alarm": next_alarm,
    }


@app.post("/api/alarms/{alarm_id}/snooze")
def snooze_alarm(alarm_id: int, payload: Optional[AlarmSnooze] = None) -> dict:
    now_dt = datetime.now()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM alarms WHERE id = ?", (alarm_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="日程闹铃不存在")
        alarm = dict(row)
        minutes = payload.minutes if payload and payload.minutes is not None else int(alarm["snooze_minutes"])
        new_remind_at = (now_dt + timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%S")
        conn.execute(
            """
            UPDATE alarms
            SET status = 'snoozed', remind_at = ?, remind_count = remind_count + 1, updated_at = ?
            WHERE id = ?
            """,
            (new_remind_at, _now_str(), alarm_id),
        )
        updated = conn.execute("SELECT * FROM alarms WHERE id = ?", (alarm_id,)).fetchone()
    return dict(updated)


@app.delete("/api/alarms/{alarm_id}")
def delete_alarm(alarm_id: int) -> dict:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM alarms WHERE id = ?", (alarm_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="日程闹铃不存在")
    return {"deleted": alarm_id}


# ---------- 食材库、身体档案与科学营养搭配接口 ----------


@app.get("/api/profile")
def get_profile() -> dict:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM user_profile WHERE id = 1").fetchone()
    profile = dict(row)
    return {**profile, "targets": calc_personal_targets(profile)}


@app.post("/api/profile")
def update_profile(payload: ProfileUpdate) -> dict:
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE user_profile
            SET height_cm = ?, weight_kg = ?, age = ?, gender = ?, goal = ?, updated_at = ?
            WHERE id = 1
            """,
            (payload.height_cm, payload.weight_kg, payload.age, payload.gender, payload.goal, _now_str()),
        )
        row = conn.execute("SELECT * FROM user_profile WHERE id = 1").fetchone()
    profile = dict(row)
    return {**profile, "targets": calc_personal_targets(profile)}


@app.get("/api/pantry")
def list_pantry() -> list[dict]:
    today = datetime.now().date()
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM pantry_items WHERE in_stock = 1 ORDER BY expires_at ASC, id DESC LIMIT 100"
        ).fetchall()
    result = []
    for r in rows:
        item = dict(r)
        days_left = None
        if item.get("expires_at"):
            try:
                exp_date = datetime.strptime(item["expires_at"][:10], "%Y-%m-%d").date()
                days_left = (exp_date - today).days
            except ValueError:
                pass
        item["days_left"] = days_left
        result.append(item)
    return result


@app.post("/api/pantry")
def add_pantry_item(payload: PantryCreate) -> dict:
    days = estimate_shelf_life_days(payload.name)
    exp = (datetime.now() + timedelta(days=days)).strftime("%Y-%m-%d")
    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO pantry_items (name, category, quantity, in_stock, purchased_at, expires_at) VALUES (?, ?, ?, 1, ?, ?)",
            (payload.name.strip(), payload.category.strip(), payload.quantity.strip(), _now_str(), exp),
        )
        row = conn.execute("SELECT * FROM pantry_items WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)


@app.delete("/api/pantry/{item_id}")
def consume_pantry_item(item_id: int) -> dict:
    with get_conn() as conn:
        cur = conn.execute("UPDATE pantry_items SET in_stock = 0 WHERE id = ?", (item_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="食材不存在")
    return {"consumed": item_id}


@app.get("/api/nutrition/today")
def nutrition_today() -> dict:
    today = _today_str()
    with get_conn() as conn:
        totals_row = conn.execute(
            """
            SELECT
                COALESCE(SUM(calories), 0) AS calories,
                COALESCE(SUM(protein_g), 0) AS protein_g,
                COALESCE(SUM(carbs_g), 0) AS carbs_g,
                COALESCE(SUM(fat_g), 0) AS fat_g,
                COALESCE(SUM(veggies_g), 0) AS veggies_g,
                COUNT(*) AS meal_count
            FROM meal_logs
            WHERE substr(logged_at, 1, 10) = ?
            """,
            (today,),
        ).fetchone()
        logs = conn.execute(
            "SELECT * FROM meal_logs WHERE substr(logged_at, 1, 10) = ? ORDER BY id DESC",
            (today,),
        ).fetchall()
        pantry_rows = conn.execute(
            "SELECT name FROM pantry_items WHERE in_stock = 1 ORDER BY id DESC"
        ).fetchall()
        profile_row = conn.execute("SELECT * FROM user_profile WHERE id = 1").fetchone()

    profile = dict(profile_row) if profile_row else None
    targets = calc_personal_targets(profile)

    totals = {
        "calories": int(totals_row["calories"]),
        "protein_g": round(float(totals_row["protein_g"]), 1),
        "carbs_g": round(float(totals_row["carbs_g"]), 1),
        "fat_g": round(float(totals_row["fat_g"]), 1),
        "veggies_g": round(float(totals_row["veggies_g"]), 1),
        "meal_count": int(totals_row["meal_count"]),
    }
    pantry_names = [r["name"] for r in pantry_rows]
    recommendations = recommend_meals(totals, pantry_names, targets)

    return {
        "date": today,
        "totals": totals,
        "targets": targets,
        "logs": [dict(r) for r in logs],
        "pantry_count": len(pantry_names),
        "recommendations": recommendations,
    }


@app.get("/api/ai/daily-brief")
def ai_daily_brief() -> dict:
    """在线后台智能引擎：综合日程、临期食材、营养缺口与财务预算生成每日行动简报。"""
    today = _today_str()
    month = datetime.now().strftime("%Y-%m")
    with get_conn() as conn:
        pending_alarms = conn.execute(
            "SELECT * FROM alarms WHERE status IN ('pending', 'snoozed') ORDER BY remind_at ASC"
        ).fetchall()
        pantry_rows = conn.execute(
            "SELECT * FROM pantry_items WHERE in_stock = 1"
        ).fetchall()
        meal_row = conn.execute(
            """
            SELECT COALESCE(SUM(calories), 0) AS calories,
                   COALESCE(SUM(protein_g), 0) AS protein_g,
                   COALESCE(SUM(veggies_g), 0) AS veggies_g
            FROM meal_logs WHERE substr(logged_at, 1, 10) = ?
            """,
            (today,),
        ).fetchone()
        profile_row = conn.execute("SELECT * FROM user_profile WHERE id = 1").fetchone()
        exp_row = conn.execute(
            "SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE tx_type = 'expense' AND substr(tx_time, 1, 7) = ?",
            (month,),
        ).fetchone()
        budget_row = conn.execute(
            "SELECT limit_amount FROM budgets WHERE month = ?", (month,)
        ).fetchone()

    profile = dict(profile_row) if profile_row else None
    targets = calc_personal_targets(profile)
    now_str = _now_str()
    overdue = [dict(a) for a in pending_alarms if a["remind_at"] <= now_str]

    today_date = datetime.now().date()
    expiring = []
    for p in pantry_rows:
        if p["expires_at"]:
            try:
                d_left = (datetime.strptime(p["expires_at"][:10], "%Y-%m-%d").date() - today_date).days
                if d_left <= 3:
                    expiring.append(f"{p['name']}(剩{d_left}天)")
            except ValueError:
                pass

    insights: list[str] = []
    if overdue:
        insights.append(f"你有 {len(overdue)} 项日程已到点未完成（如：{overdue[0]['title']}），建议优先处理或推迟。")
    if expiring:
        insights.append(f"冰箱临期预警：{'、'.join(expiring)}，系统已优先为你匹配家庭菜谱。")

    p_ratio = float(meal_row["protein_g"]) / max(1.0, targets["protein_g"])
    v_ratio = float(meal_row["veggies_g"]) / max(1.0, targets["veggies_g"])
    if p_ratio < 0.5:
        insights.append("今日蛋白质摄入不足目标一半，下顿建议补充牛肉/鱼/鸡胸或鸡蛋。")
    elif v_ratio < 0.5:
        insights.append("今日蔬菜摄入偏少，建议加一份清炒绿叶菜补足膳食纤维。")

    total_exp = float(exp_row["total"])
    if budget_row and float(budget_row["limit_amount"]) > 0:
        pct = round(total_exp / float(budget_row["limit_amount"]) * 100)
        insights.append(f"本月已支出 ¥{total_exp:.0f}（占预算 {pct}%），{'注意控制非必要外卖' if pct > 80 else '预算控制健康'}。")
    elif not insights:
        insights.append("今日生活节奏平稳，保持规律饮食与及时记账即可。")

    return {
        "generated_at": now_str,
        "mode": "online-backend",
        "overdue_count": len(overdue),
        "expiring_count": len(expiring),
        "insights": insights,
    }


@app.post("/api/ai/command")
def ai_command(payload: QuickTextTx) -> dict:
    """统一自然语言指令入口：支持一键安排全天日常、创建日程闹铃或快速记账。"""
    text = payload.text.strip()
    now_dt = datetime.now()

    # 1. 识别“安排今天/一天日常/计划”类请求（专属：午晚高峰跑单 + 网络特产一件代销 + 科学饮食）
    if any(k in text for k in ("安排", "规划", "一天", "日常", "计划")) and not re.search(r"花了?\d+", text):
        base_date = now_dt.strftime("%Y-%m-%d")
        plan_items = [
            ("特产代销：选品发圈/店铺上新", "上午黄金浏览时段，发1-2款高转化特产图文", "general", f"{base_date}T09:30:00", None, None, None),
            ("错峰早午饭（营养备战午高峰）", "吃好优质蛋白+主食，避免午高峰低血糖", "meal", f"{base_date}T10:45:00", None, None, None),
            ("午高峰跑单收工与记账", "11:15-14:00 午高峰冲单结束，点完成记录本时段跑单收入", "bill", f"{base_date}T14:00:00", None, "income", "跑单收入"),
            ("特产代销：核对订单发厂家一件代发", "趁下午厂家截单前提交订单并记录代销利润", "bill", f"{base_date}T14:40:00", None, "income", "特产代销"),
            ("晚高峰前顺路买菜", "买菜完成后可一键入库冰箱并记账", "grocery", f"{base_date}T16:40:00", None, None, None),
            ("晚高峰跑单收工与记账", "17:30-20:30 晚高峰结束，点完成记录晚高峰跑单收入", "bill", f"{base_date}T20:30:00", None, "income", "跑单收入"),
            ("快手营养晚餐提醒", "结合冰箱食材15分钟做顿热饭，注意补蔬菜", "meal", f"{base_date}T20:50:00", None, None, None),
            ("全天账单与代销售后复盘", "核对跑单/代销总利润、油电成本与明日备货", "general", f"{base_date}T22:00:00", None, None, None),
        ]
        created_alarms = []
        with get_conn() as conn:
            for title, desc, ttype, remind_at, amt, tx_t, cat in plan_items:
                if remind_at <= now_dt.strftime("%Y-%m-%dT%H:%M:%S"):
                    remind_at = (
                        datetime.strptime(remind_at, "%Y-%m-%dT%H:%M:%S") + timedelta(days=1)
                    ).strftime("%Y-%m-%dT%H:%M:%S")
                cur = conn.execute(
                    """
                    INSERT INTO alarms (title, description, task_type, remind_at, snooze_minutes, repeat_rule, amount, tx_type, category)
                    VALUES (?, ?, ?, ?, 10, 'none', ?, ?, ?)
                    """,
                    (title, desc, ttype, remind_at, amt, tx_t, cat),
                )
                created_alarms.append(
                    dict(conn.execute("SELECT * FROM alarms WHERE id = ?", (cur.lastrowid,)).fetchone())
                )
        return {
            "action": "plan_day",
            "message": f"已为你排好专属日常（{len(created_alarms)} 项：午晚高峰跑单 + 特产一件代销 + 饮食）",
            "alarms": created_alarms,
        }

    # 2. 识别单条“提醒/买菜/吃饭/闹钟”日程指令
    if any(k in text for k in ("提醒", "闹铃", "闹钟", "买菜", "吃饭", "还款")) and not any(
        k in text for k in ("花了", "消费", "支出", "付了")
    ):
        task_type: Literal["general", "grocery", "meal", "bill"] = (
            "grocery"
            if "买菜" in text
            else ("meal" if any(k in text for k in ("吃饭", "午饭", "晚饭", "早餐")) else ("bill" if "还" in text else "general"))
        )
        m_hour = re.search(r"(\d{1,2})[点:：](\d{1,2})?", text)
        if m_hour:
            hour = min(23, int(m_hour.group(1)))
            minute = min(59, int(m_hour.group(2))) if m_hour.group(2) else 0
            target_dt = now_dt.replace(hour=hour, minute=minute, second=0, microsecond=0)
            if target_dt <= now_dt:
                target_dt += timedelta(days=1)
        else:
            target_dt = now_dt + timedelta(minutes=30)

        with get_conn() as conn:
            cur = conn.execute(
                """
                INSERT INTO alarms (title, description, task_type, remind_at, snooze_minutes, repeat_rule)
                VALUES (?, ?, ?, ?, 10, 'none')
                """,
                (text, "由智能指令创建", task_type, target_dt.strftime("%Y-%m-%dT%H:%M:%S")),
            )
            alarm_row = dict(conn.execute("SELECT * FROM alarms WHERE id = ?", (cur.lastrowid,)).fetchone())
        return {
            "action": "create_alarm",
            "message": f"已添加日程：{alarm_row['title']}（{alarm_row['remind_at'].replace('T', ' ')[5:16]}）",
            "alarm": alarm_row,
        }

    # 3. 否则走智能记账
    tx = quick_create_transaction(payload)
    return {
        "action": "transaction",
        "message": f"已记账：{tx['category']} ¥{tx['amount']}（{tx['account']}）",
        "transaction": tx,
    }


@app.post("/api/nutrition/meals")
def log_meal(payload: MealLogCreate) -> dict:
    now = _now_str()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO meal_logs
                (meal_slot, mode, dish_name, calories, protein_g, carbs_g, fat_g, veggies_g, cost, logged_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.meal_slot,
                payload.mode,
                payload.dish_name.strip(),
                payload.calories,
                payload.protein_g,
                payload.carbs_g,
                payload.fat_g,
                payload.veggies_g,
                round(payload.cost, 2),
                now,
            ),
        )
        if payload.mode == "home":
            stock_rows = conn.execute("SELECT id, name FROM pantry_items WHERE in_stock = 1").fetchall()
            for sr in stock_rows:
                if sr["name"] in payload.dish_name:
                    conn.execute("UPDATE pantry_items SET in_stock = 0 WHERE id = ?", (sr["id"],))
        if payload.cost > 0:
            conn.execute(
                """
                INSERT INTO transactions (tx_type, amount, category, account, note, tx_time)
                VALUES ('expense', ?, '餐饮', '微信', ?, ?)
                """,
                (round(payload.cost, 2), f"{payload.meal_slot}: {payload.dish_name.strip()}", now),
            )
        row = conn.execute("SELECT * FROM meal_logs WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)


DIST_DIR = Path(__file__).resolve().parent.parent / "mobile" / "dist"
if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="static")
