"""科学营养搭配、个人目标计算与详细烹饪菜谱引擎。"""

from __future__ import annotations

from datetime import datetime
from typing import Any

# 默认参考目标
DEFAULT_TARGETS = {
    "calories": 2000,
    "protein_g": 75.0,
    "carbs_g": 230.0,
    "fat_g": 60.0,
    "veggies_g": 400.0,
}

# 科学菜单知识库（含详细烹饪步骤、用时与营养参数）
MEAL_CATALOG: list[dict[str, Any]] = [
    {
        "dish_name": "番茄鸡蛋滑牛肉 + 清炒西兰花 + 杂粮饭",
        "mode": "home",
        "focus": "protein",
        "cook_minutes": 18,
        "reason": "优质动物蛋白 + 维C膳食纤维 + 低GI主食，饱腹感强",
        "ingredients": ["牛肉", "番茄", "鸡蛋", "西兰花"],
        "steps": [
            "牛肉切片加少许生抽和淀粉抓匀腌 5 分钟；番茄去皮切块，西兰花焯水 1 分钟。",
            "热锅喷少许油，滑炒牛肉变色盛出；原锅炒软番茄出汁，倒入鸡蛋液和牛肉翻匀。",
            "西兰花蒜蓉快炒出锅，搭配 150g 杂粮饭即可。",
        ],
        "calories": 620,
        "protein_g": 38,
        "carbs_g": 62,
        "fat_g": 18,
        "veggies_g": 220,
        "est_cost": 22.0,
    },
    {
        "dish_name": "香煎鸡腿排 + 蒜蓉油麦菜 + 蒸南瓜",
        "mode": "home",
        "focus": "veggies",
        "cook_minutes": 15,
        "reason": "高蛋白低脂，搭配深色绿叶菜补足膳食纤维与钾镁",
        "ingredients": ["鸡胸肉", "鸡腿", "油麦菜", "生菜", "南瓜"],
        "steps": [
            "南瓜切块上锅蒸 12 分钟；鸡排用黑胡椒和盐抹匀。",
            "平底锅小火先煎鸡皮一面逼出油脂，翻面煎至金黄熟透。",
            "利用锅底余油大火快炒油麦菜 40 秒，少盐出锅。",
        ],
        "calories": 540,
        "protein_g": 36,
        "carbs_g": 52,
        "fat_g": 15,
        "veggies_g": 250,
        "est_cost": 18.0,
    },
    {
        "dish_name": "清蒸鲈鱼 + 白灼菜心 + 紫米饭",
        "mode": "home",
        "focus": "balanced",
        "cook_minutes": 16,
        "reason": "富含 Omega-3 不饱和脂肪酸与易消化蛋白，肠胃负担极低",
        "ingredients": ["鱼", "鲈鱼", "菜心", "青菜"],
        "steps": [
            "鲈鱼划花刀铺姜丝葱段，水开后大火蒸 8 分钟倒掉腥汤。",
            "淋少许蒸鱼豉油，铺葱丝浇一小勺热油激香。",
            "菜心沸水加几滴油烫熟摆盘，配紫米饭。",
        ],
        "calories": 560,
        "protein_g": 34,
        "carbs_g": 58,
        "fat_g": 16,
        "veggies_g": 200,
        "est_cost": 28.0,
    },
    {
        "dish_name": "轻食能量碗（烤鸡腿/牛排 + 双份时蔬 + 藜麦）",
        "mode": "takeout",
        "focus": "protein",
        "cook_minutes": 0,
        "reason": "外卖优选：备注酱汁分装，保证蛋白与蔬菜比例 1:2",
        "ingredients": [],
        "steps": ["点单备注：黑椒/油醋汁单独分装，不要沙拉酱；主食可选藜麦/糙米。"],
        "calories": 580,
        "protein_g": 35,
        "carbs_g": 55,
        "fat_g": 17,
        "veggies_g": 220,
        "est_cost": 32.0,
    },
    {
        "dish_name": "潮汕鲜牛肉粿条汤（少油多青菜加牛肉丸）",
        "mode": "takeout",
        "focus": "balanced",
        "cook_minutes": 0,
        "reason": "热汤暖胃、清淡少重油，补足碳水与优质蛋白",
        "ingredients": [],
        "steps": ["点单备注：免炸蒜油、多加生菜/西洋菜，先吃菜和肉再吃粿条。"],
        "calories": 550,
        "protein_g": 28,
        "carbs_g": 68,
        "fat_g": 14,
        "veggies_g": 150,
        "est_cost": 26.0,
    },
    {
        "dish_name": "蒸菜套餐（双份蒸蛋/肉饼 + 时令清炒青菜）",
        "mode": "takeout",
        "focus": "veggies",
        "cook_minutes": 0,
        "reason": "避开油炸重盐，以蒸菜+绿叶菜为主控油控钠",
        "ingredients": [],
        "steps": ["点单备注：米饭减半或换粗粮，避免浇过多肉汤汁。"],
        "calories": 590,
        "protein_g": 25,
        "carbs_g": 72,
        "fat_g": 18,
        "veggies_g": 210,
        "est_cost": 24.0,
    },
]


def calc_personal_targets(profile: dict[str, Any] | None) -> dict[str, float]:
    """基于 Mifflin-St Jeor 公式与目标动态计算每日科学营养目标。"""
    if not profile:
        return dict(DEFAULT_TARGETS)
    weight = float(profile.get("weight_kg", 65))
    height = float(profile.get("height_cm", 172))
    age = int(profile.get("age", 28))
    gender = profile.get("gender", "male")
    goal = profile.get("goal", "maintain")

    bmr = 10 * weight + 6.25 * height - 5 * age + (5 if gender == "male" else -161)
    tdee = bmr * 1.4
    if goal == "lose":
        calories = max(1300, int(round(tdee - 350)))
        protein_g = round(weight * 1.5, 1)
    elif goal == "gain":
        calories = int(round(tdee + 300))
        protein_g = round(weight * 1.6, 1)
    else:
        calories = int(round(tdee))
        protein_g = round(weight * 1.2, 1)

    fat_g = round((calories * 0.25) / 9, 1)
    carbs_g = round((calories - protein_g * 4 - fat_g * 9) / 4, 1)
    return {
        "calories": calories,
        "protein_g": protein_g,
        "carbs_g": max(100.0, carbs_g),
        "fat_g": fat_g,
        "veggies_g": 400.0,
    }


def infer_meal_slot() -> str:
    hour = datetime.now().hour
    if hour < 10:
        return "早餐"
    if hour < 14:
        return "午餐"
    if hour < 17:
        return "加餐"
    return "晚餐"


def estimate_shelf_life_days(name: str) -> int:
    """根据食材名称估算冰箱保质期天数。"""
    if any(k in name for k in ("菜", "生菜", "西兰花", "番茄", "菠菜", "豆腐", "菌")):
        return 3
    if any(k in name for k in ("鱼", "虾", "牛肉", "猪肉", "鸡", "肉")):
        return 4
    if any(k in name for k in ("蛋", "奶", "南瓜", "土豆", "胡萝卜")):
        return 10
    return 5


def recommend_meals(
    today_totals: dict[str, float],
    pantry_names: list[str],
    targets: dict[str, float] | None = None,
) -> dict[str, Any]:
    """根据今日已摄入营养缺口 + 冰箱现有食材生成科学菜单建议。"""
    tgt = targets or DEFAULT_TARGETS
    protein_ratio = today_totals.get("protein_g", 0.0) / max(1.0, tgt["protein_g"])
    veggie_ratio = today_totals.get("veggies_g", 0.0) / max(1.0, tgt["veggies_g"])
    cal_left = max(0, int(tgt["calories"]) - int(today_totals.get("calories", 0)))

    if protein_ratio < veggie_ratio and protein_ratio < 0.7:
        priority_focus = "protein"
        advice = "今日优质蛋白偏低，建议本餐优先补充肉/蛋/鱼/豆制品。"
    elif veggie_ratio < 0.7:
        priority_focus = "veggies"
        advice = "今日蔬菜膳食纤维不足，建议本餐至少搭配 200g 深色绿叶菜。"
    else:
        priority_focus = "balanced"
        advice = "今日营养结构较均衡，继续保持清淡少油、主食粗细搭配即可。"

    pantry_text = " ".join(pantry_names)
    scored_home: list[tuple[int, dict[str, Any], list[str]]] = []
    takeout_list: list[dict[str, Any]] = []

    for item in MEAL_CATALOG:
        if item["mode"] == "home":
            matched = [ing for ing in item["ingredients"] if ing in pantry_text]
            missing = [ing for ing in item["ingredients"] if ing not in pantry_text]
            score = len(matched) * 10 + (5 if item["focus"] == priority_focus else 0)
            scored_home.append((score, item, missing))
        else:
            takeout_list.append(item)

    scored_home.sort(key=lambda x: x[0], reverse=True)
    home_options = [
        {
            **item,
            "matched_pantry": [ing for ing in item["ingredients"] if ing in pantry_text],
            "to_buy": missing,
        }
        for _, item, missing in scored_home[:3]
    ]
    takeout_list.sort(key=lambda x: 1 if x["focus"] == priority_focus else 0, reverse=True)

    return {
        "meal_slot": infer_meal_slot(),
        "advice": advice,
        "calories_remaining": cal_left,
        "targets": tgt,
        "home_options": home_options,
        "takeout_options": takeout_list[:3],
    }
