export interface RecipeIngredient {
  name: string;
  amount: string;
  group: '主料' | '调料';
}

export interface RecipeStep {
  title: string;
  detail: string;
  heat?: string;
  timerMinutes?: number;
}

export interface RichMealOption {
  dish_name: string;
  mode: 'home' | 'takeout';
  focus: 'protein' | 'veggies' | 'balanced';
  difficulty: string;
  cook_minutes: number;
  cookware: string[];
  reason: string;
  tips: string;
  ingredients_detail: RecipeIngredient[];
  rich_steps: RecipeStep[];
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  veggies_g: number;
  est_cost: number;
  matched_pantry?: string[];
  to_buy?: string[];
  missing_seasonings?: string[];
  missing_cookware?: string[];
  isCustom?: boolean;
}

export interface FoodNutritionItem {
  name: string;
  category: '主食' | '蛋白' | '蔬菜' | '蛋奶油脂';
  defaultGrams: number;
  per100g: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    veggies_g: number;
  };
}

export const COMMON_FOOD_NUTRITION: FoodNutritionItem[] = [
  { name: '米饭', category: '主食', defaultGrams: 200, per100g: { calories: 116, protein_g: 2.6, carbs_g: 25.9, fat_g: 0.3, veggies_g: 0 } },
  { name: '莜面', category: '主食', defaultGrams: 150, per100g: { calories: 335, protein_g: 12.2, carbs_g: 62.0, fat_g: 5.5, veggies_g: 0 } },
  { name: '面条', category: '主食', defaultGrams: 180, per100g: { calories: 138, protein_g: 4.5, carbs_g: 28.0, fat_g: 0.7, veggies_g: 0 } },
  { name: '焙子/馒头', category: '主食', defaultGrams: 100, per100g: { calories: 233, protein_g: 7.0, carbs_g: 47.0, fat_g: 1.1, veggies_g: 0 } },
  { name: '土豆', category: '主食', defaultGrams: 150, per100g: { calories: 77, protein_g: 2.0, carbs_g: 17.2, fat_g: 0.2, veggies_g: 40 } },
  { name: '羊腿肉', category: '蛋白', defaultGrams: 150, per100g: { calories: 203, protein_g: 19.0, carbs_g: 0, fat_g: 14.0, veggies_g: 0 } },
  { name: '牛腩', category: '蛋白', defaultGrams: 150, per100g: { calories: 190, protein_g: 20.2, carbs_g: 0, fat_g: 12.0, veggies_g: 0 } },
  { name: '鸡腿肉', category: '蛋白', defaultGrams: 160, per100g: { calories: 181, protein_g: 18.5, carbs_g: 0, fat_g: 11.5, veggies_g: 0 } },
  { name: '鸡胸肉', category: '蛋白', defaultGrams: 150, per100g: { calories: 133, protein_g: 24.6, carbs_g: 1.2, fat_g: 2.5, veggies_g: 0 } },
  { name: '猪瘦肉', category: '蛋白', defaultGrams: 130, per100g: { calories: 143, protein_g: 20.3, carbs_g: 1.5, fat_g: 6.2, veggies_g: 0 } },
  { name: '豆腐/豆皮', category: '蛋白', defaultGrams: 150, per100g: { calories: 110, protein_g: 11.5, carbs_g: 4.2, fat_g: 5.0, veggies_g: 0 } },
  { name: '鸡蛋', category: '蛋奶油脂', defaultGrams: 110, per100g: { calories: 144, protein_g: 13.3, carbs_g: 2.8, fat_g: 8.8, veggies_g: 0 } },
  { name: '纯牛奶', category: '蛋奶油脂', defaultGrams: 250, per100g: { calories: 60, protein_g: 3.2, carbs_g: 4.8, fat_g: 3.2, veggies_g: 0 } },
  { name: '食用油', category: '蛋奶油脂', defaultGrams: 12, per100g: { calories: 899, protein_g: 0, carbs_g: 0, fat_g: 99.9, veggies_g: 0 } },
  { name: '大白菜', category: '蔬菜', defaultGrams: 200, per100g: { calories: 17, protein_g: 1.5, carbs_g: 3.2, fat_g: 0.1, veggies_g: 100 } },
  { name: '菠菜', category: '蔬菜', defaultGrams: 180, per100g: { calories: 28, protein_g: 2.6, carbs_g: 4.5, fat_g: 0.3, veggies_g: 100 } },
  { name: '番茄', category: '蔬菜', defaultGrams: 180, per100g: { calories: 19, protein_g: 0.9, carbs_g: 4.0, fat_g: 0.2, veggies_g: 100 } },
  { name: '黄瓜', category: '蔬菜', defaultGrams: 150, per100g: { calories: 16, protein_g: 0.8, carbs_g: 2.9, fat_g: 0.2, veggies_g: 100 } },
  { name: '青椒', category: '蔬菜', defaultGrams: 100, per100g: { calories: 22, protein_g: 1.0, carbs_g: 5.4, fat_g: 0.2, veggies_g: 100 } },
  { name: '洋葱', category: '蔬菜', defaultGrams: 100, per100g: { calories: 40, protein_g: 1.1, carbs_g: 9.0, fat_g: 0.2, veggies_g: 100 } },
  { name: '大葱', category: '蔬菜', defaultGrams: 40, per100g: { calories: 31, protein_g: 1.7, carbs_g: 6.5, fat_g: 0.3, veggies_g: 100 } },
  { name: '胡萝卜', category: '蔬菜', defaultGrams: 100, per100g: { calories: 39, protein_g: 1.0, carbs_g: 8.8, fat_g: 0.2, veggies_g: 100 } },
];

/** 根据食材名称与克数实时预估本顿饭或菜谱的营养成分。 */
export function estimateNutritionFromIngredients(
  items: Array<{ name: string; grams: number }>,
): { calories: number; protein_g: number; carbs_g: number; fat_g: number; veggies_g: number } {
  let calories = 0;
  let protein_g = 0;
  let carbs_g = 0;
  let fat_g = 0;
  let veggies_g = 0;

  for (const item of items) {
    const g = Math.max(0, Number(item.grams) || 0);
    if (!g || !item.name.trim()) continue;
    const n = item.name.trim();
    const matched =
      COMMON_FOOD_NUTRITION.find((f) => f.name === n) ||
      COMMON_FOOD_NUTRITION.find((f) => n.includes(f.name) || f.name.includes(n));
    const ratio = g / 100;
    if (matched) {
      calories += matched.per100g.calories * ratio;
      protein_g += matched.per100g.protein_g * ratio;
      carbs_g += matched.per100g.carbs_g * ratio;
      fat_g += matched.per100g.fat_g * ratio;
      veggies_g += matched.per100g.veggies_g * ratio;
    } else if (/(肉|鱼|虾|排|鸭|鸡|牛|羊)/.test(n)) {
      calories += 175 * ratio;
      protein_g += 19 * ratio;
      fat_g += 10 * ratio;
    } else if (/(菜|瓜|椒|茄|笋|菇|豆角|西红柿|萝卜|西兰花)/.test(n)) {
      calories += 24 * ratio;
      protein_g += 1.5 * ratio;
      carbs_g += 4.5 * ratio;
      veggies_g += g;
    } else if (/(饭|面|粉|饼|馒头|饺|包|粥)/.test(n)) {
      calories += 150 * ratio;
      protein_g += 4 * ratio;
      carbs_g += 30 * ratio;
    } else {
      calories += 80 * ratio;
      carbs_g += 10 * ratio;
    }
  }

  return {
    calories: Math.round(calories),
    protein_g: Number(protein_g.toFixed(1)),
    carbs_g: Number(carbs_g.toFixed(1)),
    fat_g: Number(fat_g.toFixed(1)),
    veggies_g: Math.round(veggies_g),
  };
}

export const COMMON_SEASONINGS = [
  '盐',
  '生抽',
  '老抽',
  '陈醋',
  '料酒',
  '食用油',
  '花椒粉',
  '孜然粉',
  '玉米淀粉',
  '蒜',
  '姜',
  '大葱',
];

export const COMMON_COOKWARE = ['炒锅', '炖锅/高压锅', '平底不粘锅', '蒸锅', '电饭煲'];

export const RICH_RECIPES: RichMealOption[] = [
  {
    dish_name: '葱爆羊肉（配洋葱青椒）+ 醋溜白菜 + 杂粮饭',
    mode: 'home',
    focus: 'protein',
    difficulty: '15分钟快手',
    cook_minutes: 15,
    cookware: ['炒锅', '电饭煲'],
    reason: '内蒙古鲜羊肉补铁补蛋白抗寒，配醋溜白菜解腻补维C',
    tips: '羊肉片逆纹切薄，大火快炒 1 分钟变色就盛出，久炒容易老出水；醋溜白菜出锅前沿锅边淋 15g 陈醋最脆爽。',
    ingredients_detail: [
      { name: '鲜羊腿肉', amount: '160g', group: '主料' },
      { name: '大葱', amount: '60g（1根）', group: '主料' },
      { name: '洋葱/青椒', amount: '各80g', group: '主料' },
      { name: '大白菜', amount: '220g', group: '主料' },
      { name: '杂粮米', amount: '100g（生重）', group: '主料' },
      { name: '生抽', amount: '15g', group: '调料' },
      { name: '陈醋', amount: '15g', group: '调料' },
      { name: '料酒', amount: '10g', group: '调料' },
      { name: '食用油', amount: '12g', group: '调料' },
      { name: '盐', amount: '2g', group: '调料' },
    ],
    rich_steps: [
      {
        title: '切配与腌羊肉',
        detail: '羊腿肉 160g 切薄片，加生抽 10g、料酒 10g 抓匀腌 5 分钟；大葱斜切马蹄片，洋葱青椒切块，白菜帮切斜片。',
        timerMinutes: 5,
      },
      {
        title: '先炒醋溜白菜',
        detail: '炒锅放食用油 5g，大火下白菜 220g 翻炒 1 分钟至微透明，加生抽 5g、盐 2g，沿锅边淋陈醋 15g 翻匀盛出。',
        heat: '大火',
        timerMinutes: 2,
      },
      {
        title: '大火葱爆羊肉',
        detail: '锅烧至冒微烟放油 7g，下羊肉片大火快速滑炒变色，立刻下大葱 60g、洋葱青椒各 80g 翻炒 40 秒出锅。',
        heat: '猛火快炒',
        timerMinutes: 1,
      },
    ],
    calories: 610,
    protein_g: 36,
    carbs_g: 60,
    fat_g: 20,
    veggies_g: 260,
    est_cost: 24,
  },
  {
    dish_name: '番茄土豆炖牛腩 + 凉拌黄瓜木耳',
    mode: 'home',
    focus: 'balanced',
    difficulty: '一锅省心',
    cook_minutes: 35,
    cookware: ['炖锅/高压锅', '炒锅'],
    reason: '草原牛腩配沙瓤土豆，一锅炖好能吃两顿，暖胃顶饿',
    tips: '牛腩冷水下锅焯水去血沫；如果赶时间跑单，用高压锅压 18 分钟直接软烂，比普通锅省一半时间。',
    ingredients_detail: [
      { name: '牛腩块', amount: '180g', group: '主料' },
      { name: '土豆', amount: '180g（1个）', group: '主料' },
      { name: '番茄', amount: '240g（2个）', group: '主料' },
      { name: '黄瓜', amount: '150g（1根）', group: '主料' },
      { name: '干木耳', amount: '10g（泡发）', group: '主料' },
      { name: '生抽/老抽', amount: '生抽15g / 老抽5g', group: '调料' },
      { name: '陈醋', amount: '10g', group: '调料' },
      { name: '蒜/姜', amount: '各10g', group: '调料' },
      { name: '食用油', amount: '10g', group: '调料' },
      { name: '盐', amount: '3g', group: '调料' },
    ],
    rich_steps: [
      {
        title: '牛腩焯水',
        detail: '牛腩 180g 冷水下锅加姜片 5g 煮沸撇去浮沫，捞出温水洗净；干木耳提前泡发焯水 1 分钟。',
        heat: '大火',
        timerMinutes: 5,
      },
      {
        title: '炒香番茄炖牛腩',
        detail: '锅放油 10g 炒香蒜姜和番茄块 240g 出浓汁，下牛腩、生抽 15g、老抽 5g 和热水 450g，高压锅压 18 分钟（或炖锅 35 分钟）。',
        heat: '中火',
        timerMinutes: 18,
      },
      {
        title: '下土豆收汁 + 拌黄瓜',
        detail: '加入土豆块 180g 再煮 8 分钟至软糯，加盐 2g；黄瓜拍碎加木耳、陈醋 10g、盐 1g 拌匀。',
        heat: '中火',
        timerMinutes: 8,
      },
    ],
    calories: 640,
    protein_g: 37,
    carbs_g: 58,
    fat_g: 22,
    veggies_g: 240,
    est_cost: 26,
  },
  {
    dish_name: '西红柿鸡蛋炒莜面窝窝/面片 + 拌菠菜',
    mode: 'home',
    focus: 'veggies',
    difficulty: '地道快手',
    cook_minutes: 14,
    cookware: ['炒锅', '汤锅'],
    reason: '内蒙经典低GI莜面碳水，升糖慢不犯困，配双蛋与菠菜',
    tips: '莜面本身饱腹感极强且升糖慢，非常抗饿；菠菜一定要沸水焯烫 30 秒去掉草酸再凉拌。',
    ingredients_detail: [
      { name: '莜面窝窝/面片', amount: '130g', group: '主料' },
      { name: '鸡蛋', amount: '110g（2颗）', group: '主料' },
      { name: '番茄', amount: '200g', group: '主料' },
      { name: '菠菜', amount: '200g', group: '主料' },
      { name: '蒜', amount: '10g', group: '调料' },
      { name: '生抽', amount: '15g', group: '调料' },
      { name: '陈醋', amount: '10g', group: '调料' },
      { name: '食用油', amount: '10g', group: '调料' },
      { name: '盐', amount: '2g', group: '调料' },
    ],
    rich_steps: [
      {
        title: '焯烫菠菜',
        detail: '汤锅水开下菠菜 200g 烫 30 秒捞出过凉挤干，加蒜末 10g、陈醋 10g、生抽 5g、盐 1g 拌匀。',
        heat: '大火',
        timerMinutes: 1,
      },
      {
        title: '炒番茄鸡蛋',
        detail: '炒锅放油 10g 炒熟蛋液 110g 盛出；再炒软番茄 200g 出汁，加生抽 10g、盐 1g。',
        heat: '中火',
        timerMinutes: 3,
      },
      {
        title: '下莜面翻炒裹汁',
        detail: '倒入熟莜面窝窝 130g 和鸡蛋，大火翻炒 2 分钟让莜面吸饱番茄汁即可出锅。',
        heat: '大火',
        timerMinutes: 2,
      },
    ],
    calories: 520,
    protein_g: 26,
    carbs_g: 68,
    fat_g: 14,
    veggies_g: 260,
    est_cost: 14,
  },
  {
    dish_name: '内蒙稍麦（1两半羊肉大葱）+ 羊杂/紫菜清汤 + 拌青菜',
    mode: 'takeout',
    focus: 'protein',
    difficulty: '内蒙外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '全内蒙街头巷尾都能点到，优质牛羊肉+面皮+凉拌菜均衡配齐',
    tips: '点稍麦别光吃面和肉！一定顺带点一份拍黄瓜或凉拌菠菜（约200g），蘸陈醋吃最解腻控血糖。',
    ingredients_detail: [
      { name: '羊肉大葱稍麦', amount: '1两半（约6-8个）', group: '主料' },
      { name: '清汤/砖茶', amount: '1碗（300ml）', group: '主料' },
      { name: '拍黄瓜/拌菠菜', amount: '200g', group: '主料' },
    ],
    rich_steps: [
      { title: '下单组合', detail: '美团/饿了么搜本地稍麦馆：点 1 两半羊肉稍麦 + 1 份凉拌时蔬，不要额外加炸油饼。' },
      { title: '进食顺序', detail: '先吃几口凉拌青菜和喝口热茶/清汤，再吃稍麦蘸陈醋，顶饿一下午不犯困。' },
    ],
    calories: 610,
    protein_g: 30,
    carbs_g: 65,
    fat_g: 20,
    veggies_g: 200,
    est_cost: 28,
  },
  {
    dish_name: '内蒙焖面（豆角排骨/瘦肉少油）+ 凉拌土豆丝/海带丝',
    mode: 'takeout',
    focus: 'balanced',
    difficulty: '内蒙外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '内蒙外卖高频硬菜，豆角+排骨+面条配免费面汤，热量扎实',
    tips: '焖面油脂和碳水偏高，点单备注“少油、多豆角”，再配一份小碟凉拌菜把蔬菜量拉上来。',
    ingredients_detail: [
      { name: '豆角排骨焖面（小份）', amount: '约350g', group: '主料' },
      { name: '凉拌海带丝/生菜', amount: '150g', group: '主料' },
      { name: '原汤面汤', amount: '1碗', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '备注：少油少盐、多加豆角少放肥肉，配一碗原味面汤助消化。' },
      { title: '控量技巧', detail: '如果下午跑单怕困，焖面吃七八分饱即可，把豆角和瘦肉吃完。' },
    ],
    calories: 650,
    protein_g: 28,
    carbs_g: 78,
    fat_g: 21,
    veggies_g: 180,
    est_cost: 25,
  },
  {
    dish_name: '羊杂汤（少油多汤）+ 1个全麦焙子/花卷 + 拌时蔬',
    mode: 'takeout',
    focus: 'protein',
    difficulty: '内蒙外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '跑单冷了来碗热羊杂汤最舒服，蛋白丰富且出餐极快',
    tips: '点羊杂汤尽量备注“不要太多红油/羊油”，配 1 个白焙子或花卷即可，别配太多油炸焙子。',
    ingredients_detail: [
      { name: '原味羊杂汤', amount: '1碗（约400ml）', group: '主料' },
      { name: '焙子/花卷', amount: '1个（约90g）', group: '主料' },
      { name: '凉拌青菜/黄瓜', amount: '180g', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '备注：少辣少油、多加香菜葱花；主食选普通焙子或花卷 1 个。' },
      { title: '营养提示', detail: '喝汤吃杂补充胶原和优质蛋白，配合拌菜保证膳食纤维。' },
    ],
    calories: 560,
    protein_g: 32,
    carbs_g: 56,
    fat_g: 19,
    veggies_g: 180,
    est_cost: 26,
  },
  {
    dish_name: '沙县大鸡腿饭（卤鸡腿+卤蛋+烫青菜）',
    mode: 'takeout',
    focus: 'protein',
    difficulty: '性价比外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '15~18元顶饱首选，大鸡腿+卤蛋+米饭+青菜，跑单补能量性价比极高',
    tips: '点单备注“多给点青菜、米饭正常、不要浇太多卤汁”，鸡腿去皮吃更清爽不犯困。',
    ingredients_detail: [
      { name: '卤大鸡腿', amount: '1只（约180g）', group: '主料' },
      { name: '卤蛋', amount: '1个（约55g）', group: '主料' },
      { name: '米饭+时蔬', amount: '米饭220g+青菜120g', group: '主料' },
    ],
    rich_steps: [
      { title: '下单组合', detail: '搜附近沙县小吃：点一份卤鸡腿饭，加1个卤蛋或豆干（券后通常15-18元）。' },
      { title: '能量补充', detail: '碳水足、蛋白高，吃完快速恢复体力，适合午/晚高峰前补能量。' },
    ],
    calories: 650,
    protein_g: 34,
    carbs_g: 78,
    fat_g: 18,
    veggies_g: 140,
    est_cost: 17,
  },
  {
    dish_name: '兰州牛肉拉面（加蛋 + 加萝卜/蒜苗）',
    mode: 'takeout',
    focus: 'balanced',
    difficulty: '性价比外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '出餐最快的热汤面，15元左右搞定，暖胃补水又迅速补充碳水能量',
    tips: '怕汤太咸少喝几口汤，加 1 颗卤蛋或茶叶蛋补充蛋白质，抗饿时间翻倍。',
    ingredients_detail: [
      { name: '牛肉拉面（含萝卜片）', amount: '1大碗（约450g）', group: '主料' },
      { name: '卤蛋/茶叶蛋', amount: '1个', group: '主料' },
      { name: '牛肉片', amount: '约40g', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '面条选二细或韭叶（不易坨），备注“面汤分开装、少辣油、多萝卜蒜苗”。' },
      { title: '进食技巧', detail: '先把蛋和牛肉吃掉，面条吃八分饱即可稳住血糖。' },
    ],
    calories: 610,
    protein_g: 26,
    carbs_g: 86,
    fat_g: 14,
    veggies_g: 120,
    est_cost: 16,
  },
  {
    dish_name: '杂粮煎饼果子（双蛋 + 鸡柳/里脊）+ 无糖豆浆',
    mode: 'takeout',
    focus: 'balanced',
    difficulty: '性价比外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '12~14元极致性价比！单手就能拿，赶时间或早午错峰补能量神餐',
    tips: '如果追求更少油脂，可以让老板少放薄脆（或者把薄脆换成生菜+里脊），配热豆浆完美。',
    ingredients_detail: [
      { name: '杂粮煎饼（双鸡蛋+里脊/鸡柳+生菜）', amount: '1套（约320g）', group: '主料' },
      { name: '热豆浆', amount: '1杯（350ml）', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '点“双蛋杂粮煎饼+里脊/鸡排”，备注“少刷酱、多生菜”，顺带拼单一杯豆浆。' },
      { title: '便携优势', detail: '不撒汤、边等单边吃都能快速搞定。' },
    ],
    calories: 540,
    protein_g: 27,
    carbs_g: 62,
    fat_g: 18,
    veggies_g: 90,
    est_cost: 13,
  },
  {
    dish_name: '黄焖鸡米饭（小份少油 + 土豆青椒香菇）',
    mode: 'takeout',
    focus: 'protein',
    difficulty: '性价比外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '18~20元稳稳管饱，鸡腿肉软烂入味，土豆和米饭提供持久续航能量',
    tips: '点单备注“不要鸡皮、少放油”，配菜里的香菇、青椒、土豆都吃光，汁别拌太多饭。',
    ingredients_detail: [
      { name: '黄焖鸡（鸡腿肉+香菇+土豆+青椒）', amount: '小份（约380g）', group: '主料' },
      { name: '白米饭', amount: '1盒（约220g）', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '选微辣或不辣，备注“少油少盐，米饭单独装”。' },
      { title: '补能效率', detail: '鸡肉+土豆双重能量供给，跑长单或体力消耗大时非常顶饿。' },
    ],
    calories: 680,
    protein_g: 35,
    carbs_g: 80,
    fat_g: 20,
    veggies_g: 160,
    est_cost: 19,
  },
  {
    dish_name: '双拼卤肉鸡腿饭（瘦肉+去皮鸡腿+酸菜青菜）',
    mode: 'takeout',
    focus: 'protein',
    difficulty: '性价比外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '20元以内双肉大满足，高热量高蛋白，高强度工作后的快速回血餐',
    tips: '选猪肘/猪脚拼鸡腿时备注“要瘦一点、少肥皮”，把赠送的青菜和酸菜吃完解腻。',
    ingredients_detail: [
      { name: '瘦卤肉/猪脚 + 卤鸡腿', amount: '双拼约220g', group: '主料' },
      { name: '米饭 + 配菜', amount: '约320g', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '备注“少肥肉多瘦肉、多加点配菜，卤汁少浇”。' },
      { title: '注意事项', detail: '吃完记得多喝水，避免卤味偏咸引起口渴。' },
    ],
    calories: 710,
    protein_g: 34,
    carbs_g: 82,
    fat_g: 24,
    veggies_g: 110,
    est_cost: 20,
  },
  {
    dish_name: '高性价比骨汤麻辣烫（鸡蛋+豆皮+丸子+大量绿叶菜）',
    mode: 'takeout',
    focus: 'veggies',
    difficulty: '性价比外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '16~19元自选自由度最高！唯一能轻松吃够300g蔬菜+足量蛋白的快餐',
    tips: '避开油条、炸蛋、过多麻酱；选骨汤/番茄汤底，主食选1份玉米面或宽粉+2个鸡蛋+豆皮+生菜菠菜金针菇。',
    ingredients_detail: [
      { name: '鸡蛋/鹌鹑蛋+豆皮+瘦肉丸', amount: '约180g', group: '主料' },
      { name: '生菜/菠菜/娃娃菜/金针菇', amount: '约320g', group: '主料' },
      { name: '玉米面/粉丝（1份）', amount: '约100g', group: '主料' },
    ],
    rich_steps: [
      { title: '下单技巧', detail: '优先凑满减券：菜品多选绿叶菜和菌菇（压秤不贵又补纤维），蛋白选鸡蛋+千张/腐竹。' },
      { title: '汤底选择', detail: '选原味骨汤或番茄汤，少放麻酱和红油，既省钱又低脂饱腹。' },
    ],
    calories: 560,
    protein_g: 32,
    carbs_g: 58,
    fat_g: 17,
    veggies_g: 320,
    est_cost: 18,
  },
  {
    dish_name: '老潼关/腊汁肉夹馍（瘦肉双份）+ 紫菜蛋花汤/小米粥',
    mode: 'takeout',
    focus: 'balanced',
    difficulty: '性价比外卖',
    cook_minutes: 0,
    cookware: ['免开火'],
    reason: '13~15元解决一顿！饼脆肉香配热汤热粥，消化好、价格低、能量足',
    tips: '点单备注“纯瘦肉或少肥”，搭配一碗免费/2元的小米粥或紫菜蛋花汤，干稀搭配很舒服。',
    ingredients_detail: [
      { name: '肉夹馍（偏瘦）', amount: '1个（约180g）', group: '主料' },
      { name: '小米粥/紫菜蛋花汤', amount: '1碗（350ml）', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '备注“肉夹馍多瘦肉少肥肉”，加一碗热粥或蛋花汤。' },
      { title: '补充建议', detail: '晚点可以顺路吃个苹果或黄瓜补充维生素。' },
    ],
    calories: 550,
    protein_g: 24,
    carbs_g: 64,
    fat_g: 19,
    veggies_g: 60,
    est_cost: 14,
  },
];
