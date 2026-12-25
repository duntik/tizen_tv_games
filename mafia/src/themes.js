/* «Мафия» — the three skins of the same rules: «Город» (classic), «Деревня» (kids: wolves instead of the mafia,
   nobody is killed — they are carried off to the forest or put to sleep) and «Новогодняя» (Grinches steal the
   holiday). Every player name is shown as a separate word, so no phrase here depends on the player's gender. */
var MAFIA_THEMES = (function () {
  'use strict';
  /* language: L(ru, en) from lang.js on the TV; Russian in Node unless global LANG is 'en' */
  var EN = typeof LANG !== 'undefined' && LANG === 'en';
  var L = typeof window !== 'undefined' && typeof window.L === 'function' ? window.L : function (ru, en) { return EN && en !== undefined ? en : ru; };
  /* English plurals that the Russian forms can't tell apart (мафиози / камикадзе are the same in every case) */
  var PL_EN = { mafioso: 'mafiosi', kamikaze: 'kamikazes' };
  function R(name, one, few, many, desc) {
    if (EN && PL_EN[many]) { few = many = PL_EN[many]; }
    return { name: name, one: one, few: few, many: many, desc: desc };
  }

  var city = {
    id: 'city', label: L('Город', 'Town'), title: L('Мафия', 'Mafia'), place: L('Город', 'Town'),
    teams: { town: L('город', 'town'), mafia: L('мафия', 'mafia'), solo: L('сам по себе', 'on their own') },
    family: L('Твоя семья', 'Your family'), black: L('мафия', 'mafia'), blackNot: L('не мафия', 'not mafia'), red: L('Комиссар', 'Detective'), redNot: L('не Комиссар', 'not the Detective'),
    roles: {
      civ: R(L('Мирный житель', 'Townsperson'), L('мирный', 'townsperson'), L('мирных', 'townspeople'), L('мирных', 'townspeople'), L('Ночью спишь, днём ищешь мафию. Твоё оружие — речь и голос на голосовании.', 'You sleep at night and hunt the mafia by day. Your weapons are your words and your vote.')),
      maf: R(L('Мафия', 'Mafia'), L('мафиози', 'mafioso'), L('мафиози', 'mafioso'), L('мафиози', 'mafioso'), L('Ночью вместе с семьёй выбираешь, кого убрать. Днём притворяешься мирным жителем.', 'At night you and your family choose who to get rid of. By day you pretend to be an ordinary townsperson.')),
      don: R(L('Дон', 'Don'), L('дон', 'don'), L('дона', 'dons'), L('донов', 'dons'), L('Глава мафии: стреляешь вместе с семьёй, при равенстве голосов решаешь ты. Ещё каждую ночь ищешь Комиссара.', 'Head of the mafia: you shoot with your family and break any tie. Every night you also hunt for the Detective.')),
      com: R(L('Комиссар', 'Detective'), L('комиссар', 'detective'), L('комиссара', 'detectives'), L('комиссаров', 'detectives'), L('Каждую ночь проверяешь одного игрока и утром узнаёшь, мафия ли это.', 'Every night you check one player, and in the morning you learn whether they are mafia.')),
      doc: R(L('Доктор', 'Doctor'), L('доктор', 'doctor'), L('доктора', 'doctors'), L('докторов', 'doctors'), L('Каждую ночь спасаешь одного. Одного и того же — не две ночи подряд, себя — один раз за игру.', 'Every night you save one player. Not the same one two nights running, and yourself only once a game.')),
      beauty: R(L('Красотка', 'Socialite'), L('красотка', 'socialite'), L('красотки', 'socialites'), L('красоток', 'socialites'), L('Ночью зовёшь кого-то в гости: его ход не сработает, зато и дома его не найдут. Одного и того же — не две ночи подряд.', 'At night you invite someone over: their move won\'t work, but nobody can find them at home either. Not the same one two nights running.')),
      maniac: R(L('Маньяк', 'Maniac'), L('маньяк', 'maniac'), L('маньяка', 'maniacs'), L('маньяков', 'maniacs'), L('Играешь сам за себя и каждую ночь выбираешь жертву. Победа — остаться вдвоём с кем-то. Комиссар видит тебя мирным.', 'You play for yourself and pick a victim every night. You win if only you and one other are left. The Detective sees you as a townsperson.')),
      guard: R(L('Телохранитель', 'Bodyguard'), L('телохранитель', 'bodyguard'), L('телохранителя', 'bodyguards'), L('телохранителей', 'bodyguards'), L('Каждую ночь охраняешь одного. Если на него нападут, удар примешь ты.', 'Every night you guard one player. If they are attacked, you take the hit.')),
      journ: R(L('Журналист', 'Journalist'), L('журналист', 'journalist'), L('журналиста', 'journalists'), L('журналистов', 'journalists'), L('Каждую ночь выбираешь двоих и утром узнаёшь, из одной ли они команды.', 'Every night you pick two players, and in the morning you learn whether they are on the same team.')),
      kami: R(L('Камикадзе', 'Kamikaze'), L('камикадзе', 'kamikaze'), L('камикадзе', 'kamikaze'), L('камикадзе', 'kamikaze'), L('Ночью спишь, как мирный. Если город выгонит тебя днём — заберёшь с собой одного игрока.', 'You sleep at night like a townsperson. If the town votes you out by day, you take one player with you.'))
    },
    night: {
      fall: L('Город засыпает…', 'The town falls asleep…'), sub: L('У каждого на телефоне свой ночной ход. Прячьте экраны.', 'Everyone has a night move on their phone. Hide your screens.'),
      lines: {
        maf: L('Просыпается мафия и выбирает жертву…', 'The mafia wakes up and chooses a victim…'), don: L('Дон ищет Комиссара…', 'The Don hunts for the Detective…'), com: L('Комиссар выходит на ночное дежурство…', 'The Detective starts the night shift…'),
        doc: L('Доктор спешит на вызов…', 'The Doctor rushes to a call…'), beauty: L('Красотка ждёт гостей…', 'The Socialite is expecting guests…'), maniac: L('Маньяк выходит на охоту…', 'The Maniac goes out hunting…'),
        guard: L('Телохранитель занимает пост…', 'The Bodyguard takes up position…'), journ: L('Журналист ищет сенсацию…', 'The Journalist chases a scoop…'), kami: L('Камикадзе спит вполглаза…', 'The Kamikaze sleeps with one eye open…'),
        civ: L('Мирным жителям снятся тревожные сны…', 'The townspeople have uneasy dreams…')
      },
      introSub: L('Первая ночь — ночь знакомства: мафия узнаёт друг друга, а выстрелов не будет.', 'The first night is for introductions: the mafia meet each other, and nobody gets shot.'),
      meet: L('Мафия просыпается и знакомится…', 'The mafia wake up and meet…')
    },
    morning: L('Наступает утро', 'Morning comes'), wake: L('Город просыпается…', 'The town wakes up…'),
    calm: L('Эта ночь прошла спокойно', 'A quiet night'), calmSub: L('Все живы. Пока.', 'Everyone\'s alive. For now.'),
    lost: L('Этой ночью город потерял', 'Tonight the town lost'), nightOut: L('покидает игру', 'is out of the game'),
    saved: L('Кто-то этой ночью был на волосок от гибели — но уцелел.', 'Someone came within a whisker of death tonight — but survived.'),
    dayOut: L('покидает игру', 'is out of the game'), verdict: L('Решение города', 'The town decides'),
    noneOut: L('Сегодня город никого не выгнал', 'The town voted nobody out today'), kamiTake: L('забирает с собой', 'takes along'),
    win: {
      town: [L('Город победил!', 'The town wins!'), L('Мафия поймана — улицы снова спокойны.', 'The mafia are caught — the streets are safe again.')],
      mafia: [L('Победила мафия', 'The mafia win'), L('Город теперь в руках семьи.', 'The family runs the town now.')],
      maniac: [L('Победил маньяк', 'The Maniac wins'), L('В городе не осталось никого, кто мог бы его остановить.', 'Nobody is left in town to stop them.')],
      draw: [L('Ничья', 'Draw'), L('Город опустел — победителей нет.', 'The town is empty — nobody wins.')],
      stopped: [L('Партия остановлена', 'Game stopped'), L('Ведущий завершил игру. Вот кто был кем.', 'The host ended the game. Here\'s who was who.')]
    },
    ask: {
      sus: L('Кого ты подозреваешь? Это не голосование — ответ попадёт в итоги игры.', 'Who do you suspect? This isn\'t a vote — your answer goes into the game summary.'),
      trust: L('Кому ты доверяешь больше всех? Ответ попадёт в итоги игры.', 'Who do you trust most? Your answer goes into the game summary.'),
      kill: L('Кого мафия убирает этой ночью? Решает большинство, при равенстве — Дон.', 'Who do the mafia get rid of tonight? The majority decides; the Don breaks a tie.'),
      killSolo: L('Кого мафия убирает этой ночью?', 'Who do the mafia get rid of tonight?'),
      dcheck: L('Кто, по-твоему, Комиссар? Проверь одного — утром узнаешь.', 'Who do you think the Detective is? Check one — you\'ll find out in the morning.'),
      check: L('Кого проверить? Утром узнаешь, мафия ли это.', 'Who should you check? In the morning you\'ll learn if they are mafia.'),
      shoot: L('Выстрелить этой ночью? Если попадёшь в мирного — он тоже выбывает.', 'Shoot tonight? If you hit a townsperson, they\'re out too.'),
      heal: L('Кого спасаешь этой ночью?', 'Who do you save tonight?'),
      block: L('Кого зовёшь в гости? Его ход не сработает, но и найти его этой ночью не смогут.', 'Who do you invite over? Their move won\'t work, but nobody can find them tonight either.'),
      mkill: L('Кого навестить этой ночью?', 'Who do you visit tonight?'),
      guard: L('Кого охраняешь? Если на него нападут, удар примешь ты.', 'Who do you guard? If they are attacked, you take the hit.'),
      j1: L('Выбери первого из двоих — утром узнаешь, из одной ли они команды.', 'Pick the first of two — in the morning you\'ll learn if they\'re on the same team.'),
      j2: L('Теперь второго: из одной ли они команды?', 'Now the second: are they on the same team?'),
      kamiPick: L('Кого забираешь с собой?', 'Who do you take with you?')
    },
    notes: { guest: L('тебя позвали в гости, твой ход не сработал', 'you were invited over, so your move didn\'t work'), guarded: L('напали на того, кого ты охранял(а): удар пришёлся на тебя', 'the player you guarded was attacked: you took the hit') }
  };

  var kids = {
    id: 'kids', label: L('Деревня', 'Village'), title: L('Волки', 'Wolves'), place: L('Деревня', 'Village'),
    teams: { town: L('деревня', 'village'), mafia: L('стая', 'pack'), solo: L('сам по себе', 'on their own') },
    family: L('Твоя стая', 'Your pack'), black: L('волк', 'wolf'), blackNot: L('не волк', 'not a wolf'), red: L('Сова', 'Owl'), redNot: L('не Сова', 'not the Owl'),
    roles: {
      civ: R(L('Житель деревни', 'Villager'), L('житель', 'villager'), L('жителя', 'villagers'), L('жителей', 'villagers'), L('Ночью спишь, днём ищешь волков. Твоё оружие — речь и голос на голосовании.', 'You sleep at night and hunt for wolves by day. Your weapons are your words and your vote.')),
      maf: R(L('Волк', 'Wolf'), L('волк', 'wolf'), L('волка', 'wolves'), L('волков', 'wolves'), L('Ночью вместе со стаей выбираешь, кого утащить в лес. Днём притворяешься жителем.', 'At night you and your pack choose who to carry off into the forest. By day you pretend to be a villager.')),
      don: R(L('Вожак стаи', 'Pack Leader'), L('вожак', 'pack leader'), L('вожака', 'pack leaders'), L('вожаков', 'pack leaders'), L('Ведёшь стаю: при равенстве голосов решаешь ты. Ещё каждую ночь ищешь Сову.', 'You lead the pack and break any tie. Every night you also hunt for the Owl.')),
      com: R(L('Сова', 'Owl'), L('сова', 'owl'), L('совы', 'owls'), L('сов', 'owls'), L('Ночью видишь лучше всех: проверяешь одного игрока и утром узнаёшь, волк ли это.', 'You see best at night: check one player, and in the morning learn whether they are a wolf.')),
      doc: R(L('Фея', 'Fairy'), L('фея', 'fairy'), L('феи', 'fairies'), L('фей', 'fairies'), L('Каждую ночь защищаешь одного чарами. Одного и того же — не две ночи подряд, себя — один раз за игру.', 'Every night you protect one player with a spell. Not the same one two nights running, and yourself only once a game.')),
      beauty: R(L('Сказочница', 'Storyteller'), L('сказочница', 'storyteller'), L('сказочницы', 'storytellers'), L('сказочниц', 'storytellers'), L('Ночью зовёшь кого-то слушать сказки: его ход не сработает, зато и дома его не найдут.', 'At night you invite someone to hear stories: their move won\'t work, but nobody can find them at home either.')),
      maniac: R(L('Колдун', 'Sorcerer'), L('колдун', 'sorcerer'), L('колдуна', 'sorcerers'), L('колдунов', 'sorcerers'), L('Играешь сам за себя: каждую ночь усыпляешь одного. Победа — остаться вдвоём с кем-то. Сова видит тебя жителем.', 'You play for yourself: every night you put one player to sleep. You win if only you and one other are left. The Owl sees you as a villager.')),
      guard: R(L('Богатырь', 'Knight'), L('богатырь', 'knight'), L('богатыря', 'knights'), L('богатырей', 'knights'), L('Каждую ночь охраняешь одного. Если за ним придут, ты заслонишь его собой.', 'Every night you guard one player. If someone comes for them, you shield them.')),
      journ: R(L('Сорока', 'Magpie'), L('сорока', 'magpie'), L('сороки', 'magpies'), L('сорок', 'magpies'), L('Каждую ночь выбираешь двоих и утром узнаёшь, из одной ли они команды.', 'Every night you pick two players, and in the morning you learn whether they are on the same team.')),
      kami: R(L('Ёжик', 'Hedgehog'), L('ёжик', 'hedgehog'), L('ёжика', 'hedgehogs'), L('ёжиков', 'hedgehogs'), L('Ночью спишь, как житель. Если деревня прогонит тебя днём — уведёшь с собой одного игрока.', 'You sleep at night like a villager. If the village sends you away by day, you take one player with you.'))
    },
    night: {
      fall: L('Деревня засыпает…', 'The village falls asleep…'), sub: L('У каждого на телефоне свой ночной ход. Прячьте экраны.', 'Everyone has a night move on their phone. Hide your screens.'),
      lines: {
        maf: L('Просыпаются волки и выбирают, кого утащить в лес…', 'The wolves wake up and choose who to carry off into the forest…'), don: L('Вожак ищет Сову…', 'The Pack Leader hunts for the Owl…'), com: L('Сова открывает глаза…', 'The Owl opens its eyes…'),
        doc: L('Фея готовит добрые чары…', 'The Fairy prepares a kind spell…'), beauty: L('Сказочница зовёт гостей…', 'The Storyteller invites guests…'), maniac: L('Колдун варит сонное зелье…', 'The Sorcerer brews a sleeping potion…'),
        guard: L('Богатырь встаёт на стражу…', 'The Knight stands guard…'), journ: L('Сорока собирает слухи…', 'The Magpie collects gossip…'), kami: L('Ёжик сворачивается клубком…', 'The Hedgehog curls up in a ball…'),
        civ: L('Жителям снятся сны…', 'The villagers are dreaming…')
      },
      introSub: L('Первая ночь — ночь знакомства: волки узнают друг друга и никого не трогают.', 'The first night is for introductions: the wolves meet each other and leave everyone alone.'),
      meet: L('Волки собираются в стаю…', 'The wolves gather into a pack…')
    },
    morning: L('Наступает утро', 'Morning comes'), wake: L('Деревня просыпается…', 'The village wakes up…'),
    calm: L('Эта ночь прошла спокойно', 'A quiet night'), calmSub: L('Все на месте.', 'Everyone\'s here.'),
    lost: L('Этой ночью деревня недосчиталась', 'Tonight the village is missing'), nightOut: L('засыпает до конца игры', 'is asleep until the end of the game'),
    saved: L('Кого-то этой ночью спасли — в самый последний момент!', 'Someone was saved tonight — at the very last moment!'),
    dayOut: L('уходит из деревни', 'leaves the village'), verdict: L('Решение деревни', 'The village decides'),
    noneOut: L('Сегодня деревня никого не прогнала', 'The village sent nobody away today'), kamiTake: L('уводит с собой', 'takes along'),
    win: {
      town: [L('Деревня победила!', 'The village wins!'), L('Все волки пойманы — можно спать спокойно.', 'All the wolves are caught — everyone can sleep soundly.')],
      mafia: [L('Победили волки', 'The wolves win'), L('Стая хозяйничает в деревне.', 'The pack rules the village.')],
      maniac: [L('Победил Колдун', 'The Sorcerer wins'), L('Вся деревня крепко спит.', 'The whole village is fast asleep.')],
      draw: [L('Ничья', 'Draw'), L('Деревня опустела — победителей нет.', 'The village is empty — nobody wins.')],
      stopped: [L('Партия остановлена', 'Game stopped'), L('Ведущий завершил игру. Вот кто был кем.', 'The host ended the game. Here\'s who was who.')]
    },
    ask: {
      sus: L('Кого ты подозреваешь? Это не голосование — ответ попадёт в итоги игры.', 'Who do you suspect? This isn\'t a vote — your answer goes into the game summary.'),
      trust: L('Кому ты доверяешь больше всех? Ответ попадёт в итоги игры.', 'Who do you trust most? Your answer goes into the game summary.'),
      kill: L('Кого стая утащит в лес? Решает большинство, при равенстве — Вожак.', 'Who does the pack carry off into the forest? The majority decides; the Pack Leader breaks a tie.'),
      killSolo: L('Кого волк утащит в лес этой ночью?', 'Who does the wolf carry off into the forest tonight?'),
      dcheck: L('Кто, по-твоему, Сова? Проверь одного — утром узнаешь.', 'Who do you think the Owl is? Check one — you\'ll find out in the morning.'),
      check: L('Кого проверить? Утром узнаешь, волк ли это.', 'Who should you check? In the morning you\'ll learn if they are a wolf.'),
      shoot: L('Поймать кого-то в сеть? Если это не волк — он тоже выбывает.', 'Catch someone in your net? If they\'re not a wolf, they\'re out too.'),
      heal: L('Кого защитишь чарами этой ночью?', 'Who do you protect with a spell tonight?'),
      block: L('Кого зовёшь слушать сказки? Его ход не сработает, но и найти его этой ночью не смогут.', 'Who do you invite to hear stories? Their move won\'t work, but nobody can find them tonight either.'),
      mkill: L('Кого усыпить этой ночью?', 'Who do you put to sleep tonight?'),
      guard: L('Кого охраняешь? Если за ним придут, ты заслонишь его собой.', 'Who do you guard? If someone comes for them, you shield them.'),
      j1: L('Выбери первого из двоих — утром узнаешь, из одной ли они команды.', 'Pick the first of two — in the morning you\'ll learn if they\'re on the same team.'),
      j2: L('Теперь второго: из одной ли они команды?', 'Now the second: are they on the same team?'),
      kamiPick: L('Кого уводишь с собой?', 'Who do you take with you?')
    },
    notes: { guest: L('тебя позвали слушать сказки, твой ход не сработал', 'you were invited to hear stories, so your move didn\'t work'), guarded: L('пришли за тем, кого ты охранял(а): ты заслонил(а) его собой', 'someone came for the player you guarded: you shielded them') }
  };

  var fest = {
    id: 'fest', label: L('Новогодняя', 'Christmas'), title: L('Новогодняя мафия', 'Christmas Mafia'), place: L('Снежный городок', 'Snowy Town'),
    teams: { town: L('городок', 'town'), mafia: L('гринчи', 'grinches'), solo: L('сама по себе', 'on her own') },
    family: L('Твоя банда', 'Your gang'), black: L('Гринч', 'Grinch'), blackNot: L('не Гринч', 'not a Grinch'), red: L('Дед Мороз', 'Santa'), redNot: L('не Дед Мороз', 'not Santa'),
    roles: {
      civ: R(L('Житель городка', 'Townsperson'), L('житель', 'villager'), L('жителя', 'villagers'), L('жителей', 'villagers'), L('Ночью спишь, днём ищешь Гринчей. Твоё оружие — речь и голос на голосовании.', 'You sleep at night and hunt for Grinches by day. Your weapons are your words and your vote.')),
      maf: R(L('Гринч', 'Grinch'), L('гринч', 'grinch'), L('гринча', 'grinches'), L('гринчей', 'grinches'), L('Ночью вместе с бандой решаешь, у кого украсть праздник. Днём притворяешься жителем.', 'At night you and your gang decide whose Christmas to steal. By day you pretend to be a townsperson.')),
      don: R(L('Главный Гринч', 'Head Grinch'), L('главный гринч', 'head grinch'), L('главных гринча', 'head grinches'), L('главных гринчей', 'head grinches'), L('Ведёшь банду: при равенстве голосов решаешь ты. Ещё каждую ночь ищешь Деда Мороза.', 'You lead the gang and break any tie. Every night you also hunt for Santa.')),
      com: R(L('Дед Мороз', 'Santa'), L('дед мороз', 'santa'), L('деда мороза', 'santas'), L('дедов морозов', 'santas'), L('Каждую ночь сверяешься со списком: проверяешь одного и утром узнаёшь, Гринч ли это.', 'Every night you check your list: check one player, and in the morning learn whether they are a Grinch.')),
      doc: R(L('Снегурочка', 'Snow Maiden'), L('снегурочка', 'snow maiden'), L('снегурочки', 'snow maidens'), L('снегурочек', 'snow maidens'), L('Каждую ночь возвращаешь праздник одному. Одному и тому же — не две ночи подряд, себе — один раз за игру.', 'Every night you give one player their Christmas back. Not the same one two nights running, and yourself only once a game.')),
      beauty: R(L('Хозяйка бала', 'Ball Hostess'), L('хозяйка бала', 'ball hostess'), L('хозяйки бала', 'ball hostesses'), L('хозяек бала', 'ball hostesses'), L('Ночью зовёшь кого-то на бал: его ход не сработает, зато и дома его не найдут.', 'At night you invite someone to the ball: their move won\'t work, but nobody can find them at home either.')),
      maniac: R(L('Снежная королева', 'Snow Queen'), L('снежная королева', 'snow queen'), L('снежные королевы', 'snow queens'), L('снежных королев', 'snow queens'), L('Играешь сама за себя: каждую ночь замораживаешь одного. Победа — остаться вдвоём с кем-то. Дед Мороз видит тебя жителем.', 'You play for yourself: every night you freeze one player. You win if only you and one other are left. Santa sees you as a townsperson.')),
      guard: R(L('Щелкунчик', 'Nutcracker'), L('щелкунчик', 'nutcracker'), L('щелкунчика', 'nutcrackers'), L('щелкунчиков', 'nutcrackers'), L('Каждую ночь стоишь на карауле у одного. Если за ним придут, удар примешь ты.', 'Every night you stand guard over one player. If someone comes for them, you take the hit.')),
      journ: R(L('Почтальон', 'Postman'), L('почтальон', 'postman'), L('почтальона', 'postmen'), L('почтальонов', 'postmen'), L('Каждую ночь выбираешь двоих и утром узнаёшь, из одной ли они компании.', 'Every night you pick two players, and in the morning you learn whether they are in the same crowd.')),
      kami: R(L('Хлопушка', 'Cracker'), L('хлопушка', 'cracker'), L('хлопушки', 'crackers'), L('хлопушек', 'crackers'), L('Ночью спишь, как житель. Если городок прогонит тебя днём — хлопнешь и заберёшь с собой одного.', 'You sleep at night like a townsperson. If the town sends you away by day, you go off with a bang and take one player with you.'))
    },
    night: {
      fall: L('Снежный городок засыпает…', 'Snowy Town falls asleep…'), sub: L('У каждого на телефоне свой ночной ход. Прячьте экраны.', 'Everyone has a night move on their phone. Hide your screens.'),
      lines: {
        maf: L('Гринчи крадутся за подарками…', 'The Grinches creep out for the presents…'), don: L('Главный Гринч ищет Деда Мороза…', 'The Head Grinch hunts for Santa…'), com: L('Дед Мороз сверяется со списком…', 'Santa checks his list…'),
        doc: L('Снегурочка спешит на помощь…', 'The Snow Maiden hurries to help…'), beauty: L('Хозяйка бала зовёт гостей…', 'The Ball Hostess invites guests…'), maniac: L('Снежная королева выходит на мороз…', 'The Snow Queen steps out into the frost…'),
        guard: L('Щелкунчик встаёт в караул…', 'The Nutcracker stands guard…'), journ: L('Почтальон разносит письма…', 'The Postman delivers letters…'), kami: L('Хлопушка ждёт своего часа…', 'The Cracker waits for its moment…'),
        civ: L('Жителям снятся мандарины…', 'The townspeople dream of mince pies…')
      },
      introSub: L('Первая ночь — ночь знакомства: Гринчи узнают друг друга, но пока ничего не крадут.', 'The first night is for introductions: the Grinches meet each other but don\'t steal anything yet.'),
      meet: L('Гринчи собираются в банду…', 'The Grinches form a gang…')
    },
    morning: L('Наступает утро', 'Morning comes'), wake: L('Городок просыпается…', 'The town wakes up…'),
    calm: L('Эта ночь прошла спокойно', 'A quiet night'), calmSub: L('Все подарки на месте.', 'All the presents are still here.'),
    lost: L('Этой ночью без праздника остаётся', 'Tonight, left without Christmas:'), nightOut: L('остаётся без праздника', 'is left without Christmas'),
    saved: L('Кому-то этой ночью вернули праздник — в последний момент!', 'Someone got their Christmas back tonight — at the last moment!'),
    dayOut: L('уходит лепить снеговиков', 'goes off to build snowmen'), verdict: L('Решение городка', 'The town decides'),
    noneOut: L('Сегодня городок никого не прогнал', 'The town sent nobody away today'), kamiTake: L('хлопает и забирает с собой', 'goes off with a bang and takes along'),
    win: {
      town: [L('Праздник спасён!', 'Christmas is saved!'), L('Все Гринчи пойманы — с Новым годом!', 'All the Grinches are caught — Merry Christmas and Happy New Year!')],
      mafia: [L('Гринчи украли Новый год', 'The Grinches stole Christmas'), L('Подарки у банды. Может, в следующий раз…', 'The gang has the presents. Maybe next time…')],
      maniac: [L('Победила Снежная королева', 'The Snow Queen wins'), L('Городок замёрз до самой весны.', 'The town is frozen until spring.')],
      draw: [L('Ничья', 'Draw'), L('Городок опустел — праздновать некому.', 'The town is empty — nobody\'s left to celebrate.')],
      stopped: [L('Партия остановлена', 'Game stopped'), L('Ведущий завершил игру. Вот кто был кем.', 'The host ended the game. Here\'s who was who.')]
    },
    ask: {
      sus: L('Кого ты подозреваешь? Это не голосование — ответ попадёт в итоги игры.', 'Who do you suspect? This isn\'t a vote — your answer goes into the game summary.'),
      trust: L('Кому ты доверяешь больше всех? Ответ попадёт в итоги игры.', 'Who do you trust most? Your answer goes into the game summary.'),
      kill: L('У кого банда крадёт праздник? Решает большинство, при равенстве — Главный Гринч.', 'Whose Christmas does the gang steal? The majority decides; the Head Grinch breaks a tie.'),
      killSolo: L('У кого Гринч крадёт праздник этой ночью?', 'Whose Christmas does the Grinch steal tonight?'),
      dcheck: L('Кто, по-твоему, Дед Мороз? Проверь одного — утром узнаешь.', 'Who do you think Santa is? Check one — you\'ll find out in the morning.'),
      check: L('Кого проверить по списку? Утром узнаешь, Гринч ли это.', 'Who do you check against your list? In the morning you\'ll learn if they are a Grinch.'),
      shoot: L('Забрать кого-то посохом? Если это не Гринч — он тоже выбывает.', 'Take someone away with your staff? If they\'re not a Grinch, they\'re out too.'),
      heal: L('Кому вернёшь праздник этой ночью?', 'Whose Christmas do you save tonight?'),
      block: L('Кого зовёшь на бал? Его ход не сработает, но и найти его этой ночью не смогут.', 'Who do you invite to the ball? Their move won\'t work, but nobody can find them tonight either.'),
      mkill: L('Кого заморозить этой ночью?', 'Who do you freeze tonight?'),
      guard: L('У кого стоишь в карауле? Если за ним придут, удар примешь ты.', 'Who do you stand guard over? If someone comes for them, you take the hit.'),
      j1: L('Выбери первого из двоих — утром узнаешь, из одной ли они компании.', 'Pick the first of two — in the morning you\'ll learn if they\'re in the same crowd.'),
      j2: L('Теперь второго: из одной ли они компании?', 'Now the second: are they in the same crowd?'),
      kamiPick: L('Кого забираешь с собой?', 'Who do you take with you?')
    },
    notes: { guest: L('тебя позвали на бал, твой ход не сработал', 'you were invited to the ball, so your move didn\'t work'), guarded: L('пришли за тем, у кого ты стоял(а) в карауле: удар пришёлся на тебя', 'someone came for the player you guarded: you took the hit') }
  };

  var all = { city: city, kids: kids, fest: fest };
  if (typeof module !== 'undefined' && module.exports) { module.exports = all; }
  return all;
})();
