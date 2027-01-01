"""SQLite 数据库初始化与基础连接工具。"""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "app.db"
DB_PATH = Path(os.environ.get("APP_DB_PATH", str(DEFAULT_DB_PATH)))


def _ensure_column(conn: sqlite3.Connection, table: str, column: str, definition: str) -> None:
    """平滑迁移：若旧表缺少新字段则自动补充。"""
    cols = {row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def init_db() -> None:
    """初始化记账、日程闹铃、食材库、身体档案与饮食营养表结构。"""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                tx_type TEXT NOT NULL CHECK (tx_type IN ('expense', 'income')),
                amount REAL NOT NULL CHECK (amount > 0),
                category TEXT NOT NULL,
                account TEXT NOT NULL DEFAULT '微信',
                note TEXT NOT NULL DEFAULT '',
                tx_time TEXT NOT NULL,
                linked_alarm_id INTEGER,
                counterparty TEXT NOT NULL DEFAULT '',
                settlement_status TEXT NOT NULL DEFAULT 'settled',
                related_title TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
            );
            """
        )
        _ensure_column(conn, "transactions", "counterparty", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "transactions", "settlement_status", "TEXT NOT NULL DEFAULT 'settled'")
        _ensure_column(conn, "transactions", "related_title", "TEXT NOT NULL DEFAULT ''")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS alarms (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                task_type TEXT NOT NULL DEFAULT 'general'
                    CHECK (task_type IN ('general', 'grocery', 'meal', 'bill')),
                remind_at TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'snoozed', 'done')),
                snooze_minutes INTEGER NOT NULL DEFAULT 10,
                repeat_rule TEXT NOT NULL DEFAULT 'none'
                    CHECK (repeat_rule IN ('none', 'daily', 'weekly', 'monthly')),
                remind_count INTEGER NOT NULL DEFAULT 0,
                amount REAL,
                tx_type TEXT CHECK (tx_type IN ('expense', 'income') OR tx_type IS NULL),
                category TEXT,
                completed_at TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
            );
            """
        )
        _ensure_column(conn, "alarms", "task_type", "TEXT NOT NULL DEFAULT 'general'")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS budgets (
                month TEXT PRIMARY KEY,
                limit_amount REAL NOT NULL CHECK (limit_amount >= 0),
                updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
            );
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS pantry_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT '蔬菜',
                quantity TEXT NOT NULL DEFAULT '1份',
                in_stock INTEGER NOT NULL DEFAULT 1,
                purchased_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
                expires_at TEXT
            );
            """
        )
        _ensure_column(conn, "pantry_items", "expires_at", "TEXT")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS meal_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                meal_slot TEXT NOT NULL DEFAULT '午餐',
                mode TEXT NOT NULL DEFAULT 'home' CHECK (mode IN ('home', 'takeout', 'dineout')),
                dish_name TEXT NOT NULL,
                calories INTEGER NOT NULL DEFAULT 0,
                protein_g REAL NOT NULL DEFAULT 0,
                carbs_g REAL NOT NULL DEFAULT 0,
                fat_g REAL NOT NULL DEFAULT 0,
                veggies_g REAL NOT NULL DEFAULT 0,
                cost REAL NOT NULL DEFAULT 0,
                logged_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
            );
            """
        )

        # 个人身体档案表（用于动态计算每日科学营养目标）
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_profile (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                height_cm REAL NOT NULL DEFAULT 172,
                weight_kg REAL NOT NULL DEFAULT 65,
                age INTEGER NOT NULL DEFAULT 28,
                gender TEXT NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female')),
                goal TEXT NOT NULL DEFAULT 'maintain' CHECK (goal IN ('lose', 'maintain', 'gain')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
            );
            """
        )
        conn.execute("INSERT OR IGNORE INTO user_profile (id) VALUES (1);")

        # 手机与电脑本地版双向全量快照同步表
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS local_snapshots (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )

        conn.commit()


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    """获取带有 Row 字典映射的数据库连接。"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()
