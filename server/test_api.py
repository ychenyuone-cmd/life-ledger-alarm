"""后端记账与强提醒闹铃核心闭环测试。"""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path

# 在导入 db/main 前指定临时测试数据库路径
TMP_DIR = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["APP_DB_PATH"] = str(Path(TMP_DIR.name) / "test.db")

from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402


class TestLifeLedgerAlarm(unittest.TestCase):
    """验证记账、预算、闹铃推迟与完成自动入账闭环。"""

    def setUp(self) -> None:
        self.client_cm = TestClient(app)
        self.client = self.client_cm.__enter__()

    def tearDown(self) -> None:
        self.client_cm.__exit__(None, None, None)

    def test_ledger_and_alarm_flow(self) -> None:
        # 1. 健康检查
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)

        # 2. 设置预算并记一笔账
        res_budget = self.client.post("/api/ledger/budget", json={"limit_amount": 3000})
        self.assertEqual(res_budget.status_code, 200)

        res_tx = self.client.post(
            "/api/transactions",
            json={"tx_type": "expense", "amount": 45.5, "category": "餐饮", "note": "午饭"},
        )
        self.assertEqual(res_tx.status_code, 200)
        self.assertEqual(res_tx.json()["amount"], 45.5)

        # 3. 创建带关联金额的强提醒闹铃
        res_alarm = self.client.post(
            "/api/alarms",
            json={
                "title": "还信用卡",
                "remind_at": "2027-01-01 09:00",
                "snooze_minutes": 15,
                "amount": 1200,
                "tx_type": "expense",
                "category": "还款",
            },
        )
        self.assertEqual(res_alarm.status_code, 200)
        alarm_id = res_alarm.json()["id"]

        # 4. 测试推迟提醒
        res_snooze = self.client.post(f"/api/alarms/{alarm_id}/snooze", json={"minutes": 10})
        self.assertEqual(res_snooze.status_code, 200)
        self.assertEqual(res_snooze.json()["status"], "snoozed")
        self.assertEqual(res_snooze.json()["remind_count"], 1)

        # 5. 测试点击完成并触发自动记账
        res_done = self.client.post(f"/api/alarms/{alarm_id}/complete")
        self.assertEqual(res_done.status_code, 200)
        data = res_done.json()
        self.assertEqual(data["alarm"]["status"], "done")
        self.assertIsNotNone(data["auto_transaction"])
        self.assertEqual(data["auto_transaction"]["amount"], 1200.0)

        # 6. 验证汇总数据：45.5 + 1200 = 1245.5
        res_sum = self.client.get("/api/ledger/summary")
        self.assertEqual(res_sum.status_code, 200)
        self.assertEqual(res_sum.json()["total_expense"], 1245.5)
        self.assertEqual(res_sum.json()["budget_remaining"], 1754.5)

        # 7. 验证买菜日程 -> 完成同步记账与冰箱入库 -> 营养推荐接口
        res_grocery = self.client.post(
            "/api/alarms",
            json={"title": "去买菜", "task_type": "grocery", "remind_at": "2027-01-01 10:00"},
        )
        self.assertEqual(res_grocery.status_code, 200)
        g_id = res_grocery.json()["id"]

        res_g_done = self.client.post(
            f"/api/alarms/{g_id}/complete",
            json={"amount": 68.0, "grocery_items": ["牛肉", "番茄", "西兰花"]},
        )
        self.assertEqual(res_g_done.status_code, 200)
        self.assertEqual(len(res_g_done.json()["added_pantry"]), 3)

        res_nut = self.client.get("/api/nutrition/today")
        self.assertEqual(res_nut.status_code, 200)
        self.assertGreaterEqual(res_nut.json()["pantry_count"], 3)
        self.assertTrue(len(res_nut.json()["recommendations"]["home_options"]) > 0)

        # 8. 验证身体档案动态目标、一句话快记、做饭自动扣减冰箱食材
        res_prof = self.client.post(
            "/api/profile",
            json={"height_cm": 175, "weight_kg": 70, "age": 28, "gender": "male", "goal": "lose"},
        )
        self.assertEqual(res_prof.status_code, 200)
        self.assertGreater(res_prof.json()["targets"]["protein_g"], 90)

        res_quick = self.client.post("/api/transactions/quick", json={"text": "午饭外卖花了32.5支付宝付"})
        self.assertEqual(res_quick.status_code, 200)
        self.assertEqual(res_quick.json()["amount"], 32.5)
        self.assertEqual(res_quick.json()["account"], "支付宝")
        self.assertEqual(res_quick.json()["category"], "餐饮")

        # 9. 做一顿“番茄鸡蛋滑牛肉 + 清炒西兰花”自动扣减牛肉/番茄/西兰花
        res_meal_alarm = self.client.post(
            "/api/alarms",
            json={"title": "吃晚饭", "task_type": "meal", "remind_at": "2027-01-01 18:30"},
        )
        m_id = res_meal_alarm.json()["id"]
        res_m_done = self.client.post(
            f"/api/alarms/{m_id}/complete",
            json={
                "meal_mode": "home",
                "dish_name": "番茄鸡蛋滑牛肉 + 清炒西兰花",
                "calories": 620,
                "protein_g": 38,
                "veggies_g": 220,
            },
        )
        self.assertEqual(res_m_done.status_code, 200)
        self.assertEqual(set(res_m_done.json()["consumed_pantry"]), {"牛肉", "番茄", "西兰花"})

        # 10. 验证在线后台智能简报接口
        res_brief = self.client.get("/api/ai/daily-brief")
        self.assertEqual(res_brief.status_code, 200)
        self.assertEqual(res_brief.json()["mode"], "online-backend")
        self.assertTrue(len(res_brief.json()["insights"]) > 0)

        # 11. 验证手机支付通知自动记账 + 自动归入当前进行中的买菜任务
        from datetime import datetime
        now_remind = datetime.now().strftime("%Y-%m-%d %H:%M")
        res_g2 = self.client.post(
            "/api/alarms",
            json={"title": "下班去生鲜超市买菜", "task_type": "grocery", "remind_at": now_remind},
        )
        g2_id = res_g2.json()["id"]

        res_ingest = self.client.post(
            "/api/transactions/auto-ingest",
            json={
                "source": "samsung",
                "raw_text": "三星钱包：向永辉生鲜超市付款 56.80 元",
                "auto_complete_task": True,
            },
        )
        self.assertEqual(res_ingest.status_code, 200)
        ingest_data = res_ingest.json()
        self.assertEqual(ingest_data["transaction"]["amount"], 56.8)
        self.assertEqual(ingest_data["transaction"]["account"], "三星钱包")
        self.assertEqual(ingest_data["transaction"]["category"], "买菜")
        self.assertEqual(ingest_data["transaction"]["linked_alarm_id"], g2_id)
        self.assertEqual(ingest_data["matched_alarm"]["status"], "done")

        # 12. 验证统一自然语言指令接口（安排一天日常 + 单条日程 + 跑单/特产代销收入）
        res_cmd1 = self.client.post("/api/ai/command", json={"text": "可以安排我今天一天的日常吗？"})
        self.assertEqual(res_cmd1.status_code, 200)
        self.assertEqual(res_cmd1.json()["action"], "plan_day")
        self.assertEqual(len(res_cmd1.json()["alarms"]), 8)

        res_cmd2 = self.client.post("/api/ai/command", json={"text": "晚上8点提醒我喝牛奶"})
        self.assertEqual(res_cmd2.status_code, 200)
        self.assertEqual(res_cmd2.json()["action"], "create_alarm")

        res_cmd3 = self.client.post("/api/ai/command", json={"text": "午高峰跑单赚了180"})
        self.assertEqual(res_cmd3.status_code, 200)
        self.assertEqual(res_cmd3.json()["transaction"]["tx_type"], "income")
        self.assertEqual(res_cmd3.json()["transaction"]["category"], "跑单收入")

        res_cmd4 = self.client.post("/api/ai/command", json={"text": "特产代销利润65"})
        self.assertEqual(res_cmd4.status_code, 200)
        self.assertEqual(res_cmd4.json()["transaction"]["tx_type"], "income")
        self.assertEqual(res_cmd4.json()["transaction"]["category"], "特产代销")

        # 13. 验证账本相互信息（往来方/待收结清/关联日程）与电脑本地版快照同步
        res_cp = self.client.post(
            "/api/transactions",
            json={
                "tx_type": "income",
                "amount": 260,
                "category": "特产代销",
                "account": "微信",
                "note": "羊肉干两箱待打款",
                "counterparty": "王老板",
                "settlement_status": "receivable",
                "related_title": "特产代销核对订单发厂家",
            },
        )
        self.assertEqual(res_cp.status_code, 200)
        cp_tx = res_cp.json()
        self.assertEqual(cp_tx["counterparty"], "王老板")
        self.assertEqual(cp_tx["settlement_status"], "receivable")
        self.assertEqual(cp_tx["related_title"], "特产代销核对订单发厂家")

        res_settle = self.client.patch(
            f"/api/transactions/{cp_tx['id']}",
            json={"settlement_status": "settled"},
        )
        self.assertEqual(res_settle.status_code, 200)
        self.assertEqual(res_settle.json()["settlement_status"], "settled")

        snap_json = '{"nextId":2,"transactions":[],"alarms":[],"learnedRules":[{"id":"r1","keyword":"王老板","kind":"tx","category":"特产代销","hit_count":3,"updated_at":"2027-01-01T12:00:00"}]}'
        res_up = self.client.post("/api/sync/snapshot", json={"payload_json": snap_json})
        self.assertEqual(res_up.status_code, 200)
        self.assertTrue(res_up.json()["ok"])

        res_down = self.client.get("/api/sync/snapshot")
        self.assertEqual(res_down.status_code, 200)
        self.assertTrue(res_down.json()["ok"])
        self.assertEqual(res_down.json()["payload_json"], snap_json)


if __name__ == "__main__":
    unittest.main()
