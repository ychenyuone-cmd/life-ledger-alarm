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
];
