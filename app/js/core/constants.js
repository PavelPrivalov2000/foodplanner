// Справочные константы FoodPlanner. Никакой логики — только словари.

export const CATEGORIES = {
  breakfast: { name: 'Завтраки', ic: 'c_breakfast', hue: 32 },
  porridge: { name: 'Каши', ic: 'c_porridge', hue: 40 },
  soup: { name: 'Супы', ic: 'c_soup', hue: 12 },
  meat: { name: 'Мясные блюда', ic: 'c_meat', hue: 4 },
  chicken: { name: 'Курица', ic: 'c_chicken', hue: 24 },
  fish: { name: 'Рыба', ic: 'c_fish', hue: 200 },
  side: { name: 'Гарниры и крупы', ic: 'c_side', hue: 45 },
  potato: { name: 'Из картофеля', ic: 'c_potato', hue: 38 },
  veg: { name: 'Овощные блюда', ic: 'c_veg', hue: 90 },
  pasta: { name: 'Макароны', ic: 'c_pasta', hue: 36 },
  salad: { name: 'Салаты', ic: 'c_salad', hue: 100 },
  eggs: { name: 'Из яиц', ic: 'c_eggs', hue: 48 },
  cottage: { name: 'Из творога', ic: 'c_cottage', hue: 52 },
  snack: { name: 'Перекусы', ic: 'c_snack', hue: 60 },
};

export const MEALS = {
  breakfast: { name: 'Завтрак', short: 'Завтрак', ic: 'm_breakfast' },
  lunch: { name: 'Обед', short: 'Обед', ic: 'm_lunch' },
  dinner: { name: 'Ужин', short: 'Ужин', ic: 'm_dinner' },
  snack: { name: 'Перекус', short: 'Перекус', ic: 'c_snack' },
};
export const MEAL_ORDER = ['breakfast', 'lunch', 'snack', 'dinner'];

export const EQUIPMENT = {
  stove: 'Плита',
  oven: 'Духовка',
  microwave: 'Микроволновка',
  multicooker: 'Мультиварка',
  blender: 'Блендер',
  mixer: 'Миксер',
};

export const METHODS = {
  boil: 'Варка',
  fry: 'Жарка',
  stew: 'Тушение',
  bake: 'Запекание',
  steam: 'На пару',
  raw: 'Без термообработки',
  microwave: 'В микроволновке',
};

export const RESTRICTIONS = {
  vegetarian: { name: 'Вегетарианское', excludeTags: ['meat', 'poultry', 'fish'] },
  noPork: { name: 'Без свинины', excludeTags: ['pork'] },
  noFish: { name: 'Без рыбы', excludeTags: ['fish'] },
  lactoseFree: { name: 'Без молочных продуктов', excludeTags: ['dairy'] },
  glutenFree: { name: 'Без глютена', excludeTags: ['gluten'] },
  eggFree: { name: 'Аллергия на яйца', excludeTags: ['egg'] },
  nutFree: { name: 'Аллергия на орехи', excludeTags: ['nuts'] },
  noMushrooms: { name: 'Без грибов', excludeTags: ['mushroom'] },
};

// Уровни сложности — пресеты конкретных параметров. Пользователь может поменять любой параметр отдельно.
export const COMPLEXITY_LEVELS = {
  1: {
    name: 'Очень простые', hint: 'До 15 минут у плиты, минимум продуктов',
    maxActive: 15, maxTotal: 30, maxIngredients: 6, maxDishes: 2, maxDifficulty: 1,
    allowOven: false, allowBaking: false, allowDough: false, allowComplexSauce: false, allowRare: false, allowLongPrep: false,
  },
  2: {
    name: 'Обычная домашняя еда', hint: 'Привычные блюда, до 30 минут активной готовки',
    maxActive: 30, maxTotal: 70, maxIngredients: 10, maxDishes: 3, maxDifficulty: 2,
    allowOven: true, allowBaking: false, allowDough: false, allowComplexSauce: false, allowRare: false, allowLongPrep: false,
  },
  3: {
    name: 'Средней сложности', hint: 'Соусы, духовка, до часа активной готовки',
    maxActive: 60, maxTotal: 150, maxIngredients: 14, maxDishes: 5, maxDifficulty: 3,
    allowOven: true, allowBaking: true, allowDough: true, allowComplexSauce: true, allowRare: true, allowLongPrep: true,
  },
  4: {
    name: 'Без ограничений', hint: 'Все блюда базы',
    maxActive: 999, maxTotal: 9999, maxIngredients: 99, maxDishes: 99, maxDifficulty: 4,
    allowOven: true, allowBaking: true, allowDough: true, allowComplexSauce: true, allowRare: true, allowLongPrep: true,
  },
};

export const CHAINS = ['Лента', 'Пятёрочка', 'Дикси', 'Магнит', 'Перекрёсток', 'Ашан', 'Окей', 'Метро', 'Верный', 'Самокат'];
export const CITIES = ['Санкт-Петербург'];

export const RATING = {
  like: { name: 'Нравится', ic: 'heart' },
  dislike: { name: 'Не нравится', ic: 'thumbdown' },
  hard: { name: 'Слишком сложно', ic: 'gauge' },
  skip: { name: 'Пропущено', ic: 'skip' },
};

export const PRICE_STALE_DAYS = 7;
export const PRICE_VERY_STALE_DAYS = 30;

// Понятные обозначения сложности вместо точек.
export const DIFFICULTY = { 1: 'Очень простое', 2: 'Простое', 3: 'Среднее', 4: 'Сложное' };

export const ROLE_NAMES = { main: 'Основное', side: 'Гарнир', extra: 'Дополнение', soup: 'Суп', complete: 'Блюдо' };
