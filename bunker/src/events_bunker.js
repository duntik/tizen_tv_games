/* «Бункер» — events between rounds. All texts are original.
   dilemma: [id, ru title, ru situation, en title, en situation, options]
     option: [ru label, en label, chance of the good outcome, good effects, ru good, en good, bad effects, ru bad, en bad]
   event (no choice): [id, ru title, ru text, en title, en text, effects]
   Effects: meter changes (food+2 …), place+1 / place-1, reveal (a random player in the bunker shows a hidden card),
   peek (the next threat is shown at once), cure (a sick player in the bunker is cured), sick (someone falls ill),
   bagloss (someone's baggage is lost), special (someone gets an extra special card). */
var BK_EVENTS = {
  dilemmas: [
    ["wounded", "Раненый у двери", "Ночью в шлюз стучит человек в крови. Говорит, что он врач.", "Wounded at the door", "At night a man covered in blood knocks on the airlock. He says he's a doctor.", [
      ["Впустить и выходить", "Let him in and nurse him", 0.6, "food-1 med+3", "Он и правда врач: оставил запас лекарств и ушёл на рассвете.", "He really was a doctor: he left a stock of medicine and went on at dawn.", "food-2 sick", "Он оказался заразен. Лекарств он не оставил — оставил кашель.", "He turned out to be contagious. He left no medicine — only a cough."],
      ["Не открывать", "Keep the door shut", 1, "mor-1", "Стук стихает к утру. Все делают вид, что спали.", "The knocking stops by morning. Everyone pretends they were asleep."]]],
    ["radio", "Голос в эфире", "Радио ловит женский голос: «Если кто-то жив — ответьте, у нас есть еда».", "A voice on the air", "The radio picks up a voice: “If anyone is alive, answer — we have food.”", [
      ["Ответить", "Answer", 0.5, "food+3 mor+1", "Это соседний бункер. Через неделю у двери ждут три ящика консервов.", "It's the next bunker. A week later three crates of tins are waiting at the door.", "def-2", "Это была приманка. Теперь кто-то знает, где вы.", "It was bait. Now someone knows where you are."],
      ["Молчать", "Stay silent", 1, "", "Голос повторяет призыв ещё три дня и замолкает.", "The voice repeats its call for three more days, then falls silent."]]],
    ["floodstore", "Склад затапливает", "Прорвало трубу. Успеть можно только в одно место: к еде или к генератору.", "The store is flooding", "A pipe has burst. There's only time to reach one place: the food or the generator.", [
      ["Спасать еду", "Save the food", 1, "power-2", "Еду вынесли, но генератор залило — свет мигает.", "The food is saved, but the generator got wet and the lights flicker."],
      ["Спасать генератор", "Save the generator", 1, "food-3", "Генератор цел, а мешки с крупой поплыли.", "The generator is fine, but the sacks of grain floated away."]]],
    ["stranger", "Ребёнок снаружи", "На камере — ребёнок лет восьми, один, без маски.", "A child outside", "The camera shows a child of about eight, alone, with no mask.", [
      ["Забрать внутрь", "Bring the child in", 0.8, "food-1 mor+2", "Девочка оказывается тихой и смышлёной. Бункер оживает.", "She turns out to be quiet and clever. The bunker comes alive.", "food-1 sick", "Ребёнка спасли, но он принёс с собой простуду.", "The child is saved but brought a cold in with them."],
      ["Оставить снаружи", "Leave the child outside", 1, "mor-3", "Об этом никто не говорит. Но все помнят.", "Nobody talks about it. But everyone remembers."]]],
    ["powercut", "Отключение света", "Генератор надо остановить на сутки. Чем пожертвовать — вентиляцией или оранжереей?", "Power cut", "The generator must stop for a day. What do you sacrifice — the ventilation or the greenhouse?", [
      ["Выключить вентиляцию", "Switch off the ventilation", 0.7, "", "Сутки было душно, но все целы.", "A stuffy day, but everyone is fine.", "air-2", "Без вентиляции стало плохо двоим. Фильтры потом не сразу завелись.", "Two people felt faint without ventilation, and the filters were slow to restart."],
      ["Выключить оранжерею", "Switch off the greenhouse", 1, "food-2", "Рассада погибла. Придётся начинать заново.", "The seedlings died. You'll have to start again."]]],
    ["rumour", "Слух", "Кто-то шепчет, что один из вас что-то скрывает. Устроить проверку?", "A rumour", "Someone whispers that one of you is hiding something. Hold an inquiry?", [
      ["Проверка: всё на стол", "Inquiry: cards on the table", 1, "reveal mor-1", "Один из жителей вынужден открыть свою тайну.", "One resident has to reveal a secret."],
      ["Не верить слухам", "Ignore the rumour", 1, "mor+1", "Слух затихает, атмосфера становится легче.", "The rumour dies away and the mood lifts."]]],
    ["trader", "Торговец", "У двери человек с тележкой: меняет патроны на еду.", "A trader", "A man with a cart at the door: he trades ammunition for food.", [
      ["Купить патроны", "Buy ammunition", 1, "food-2 def+2", "Ящик патронов теперь стоит в оружейной.", "A crate of ammunition now sits in the armoury."],
      ["Продать патроны", "Sell ammunition", 1, "food+2 def-2", "Еды стало больше, защищаться — нечем.", "More food, less to defend yourselves with."],
      ["Прогнать", "Send him away", 1, "", "Торговец пожимает плечами и уходит в метель.", "The trader shrugs and walks off into the snow."]]],
    ["seedvault", "Хранилище семян", "Карта старого хранилища семян в трёх километрах. Сходить?", "The seed vault", "A map to an old seed vault three kilometres away. Go?", [
      ["Идти", "Go", 0.55, "food+4", "Вернулись с ящиком семян — оранжерея будет кормить годами.", "They come back with a crate of seeds — the greenhouse will feed you for years.", "med-1 mor-1", "Хранилище разграблено, а дорога далась тяжело.", "The vault has been looted, and the journey was hard."],
      ["Не рисковать", "Don't risk it", 1, "", "Карта висит на стене как напоминание.", "The map stays on the wall as a reminder."]]],
    ["dog", "Пёс у входа", "Худая собака скулит под дверью уже третий день.", "A dog at the entrance", "A thin dog has been whining at the door for three days.", [
      ["Взять собаку", "Take the dog in", 0.75, "food-1 def+1 mor+2", "Пёс быстро становится общим любимцем и сторожем.", "The dog quickly becomes everyone's favourite and the watchman.", "food-1 med-1", "Пёс славный, но принёс блох и лишай.", "A lovely dog, but it brought fleas and mange."],
      ["Не брать", "Leave it", 1, "mor-1", "Скулёж прекращается. Никто не проверяет почему.", "The whining stops. Nobody checks why."]]],
    ["rations", "Урезать пайки?", "Еды хватит, если есть меньше. Но все и так голодные.", "Cut the rations?", "The food will last if everyone eats less. But you're all hungry already.", [
      ["Урезать", "Cut them", 1, "food+3 mor-2", "Запасы растут, настроение — нет.", "The supplies grow; the mood doesn't."],
      ["Оставить как есть", "Keep them as they are", 1, "mor+1", "Сытый бункер — спокойный бункер. Пока что.", "A fed bunker is a calm bunker. For now."]]],
    ["experiment", "Эксперимент", "Учёные предлагают проверить, можно ли пить воду из лужи у входа, если её облучить ультрафиолетом.", "An experiment", "Someone suggests testing whether the puddle by the entrance is drinkable after UV treatment.", [
      ["Попробовать", "Try it", 0.5, "water+3", "Работает! Ещё один источник воды.", "It works! Another water source.", "sick water-1", "Не работает. А кто-то успел глотнуть.", "It doesn't work. And somebody already took a sip."],
      ["Не надо", "No thanks", 1, "", "Лужа остаётся лужей.", "The puddle stays a puddle."]]],
    ["mutineers", "Ночное собрание", "Трое собираются ночью на кухне и замолкают, когда кто-то входит.", "A midnight meeting", "Three people meet in the kitchen at night and fall silent when anyone walks in.", [
      ["Вывести на чистую воду", "Bring it into the open", 0.6, "mor+1", "Оказалось, они готовили сюрприз ко дню рождения бункера.", "It turns out they were planning a surprise for the bunker's birthday.", "mor-2 def-1", "Разговор перерос в драку. Помирились не все.", "The talk turned into a fight. Not everyone made up."],
      ["Не вмешиваться", "Stay out of it", 1, "mor-1", "Шёпот продолжается. Все спят вполглаза.", "The whispering goes on. Everyone sleeps with one eye open."]]],
    ["medicine", "Лекарство для одного", "Последняя ампула. Отдать сейчас больному или сохранить на худший день?", "Medicine for one", "The last ampoule. Give it to a sick person now, or save it for a worse day?", [
      ["Отдать сейчас", "Use it now", 1, "cure", "Одному из жителей становится заметно лучше.", "One of the residents gets noticeably better."],
      ["Сохранить", "Save it", 1, "med+1", "Ампула лежит в сейфе. Ключ у всех на виду.", "The ampoule sits in the safe. The key is in plain sight."]]],
    ["drill", "Учебная тревога", "Устроить ночную учебную тревогу, чтобы все знали, что делать?", "A drill", "Hold a night drill so everyone knows what to do?", [
      ["Устроить", "Do it", 1, "def+2 mor-1", "Все ворчат, но теперь знают свои места.", "Everyone grumbles, but now they know their stations."],
      ["Не пугать людей", "Don't scare people", 1, "mor+1", "Спокойная ночь. Хорошо бы, чтобы и дальше так.", "A quiet night. Let's hope it stays that way."]]],
    ["party", "Праздник", "Месяц под землёй. Может, устроить праздник и открыть деликатесы?", "A celebration", "A month underground. Throw a party and open the delicacies?", [
      ["Гулять!", "Party!", 1, "food-1 mor+3", "Песни, танцы и тосты за тех, кто снаружи.", "Songs, dancing and toasts to those outside."],
      ["Экономить", "Save it", 1, "mor-1", "Деликатесы ждут лучших времён. Люди — тоже.", "The delicacies wait for better times. So do the people."]]],
    ["deserter", "Солдат-дезертир", "У двери солдат с автоматом. Предлагает защиту в обмен на место.", "A deserter", "A soldier with a rifle at the door. He offers protection in exchange for a place.", [
      ["Пустить", "Let him in", 0.5, "def+3 food-2", "Он держит слово: дверь теперь под охраной.", "He keeps his word: the door is guarded now.", "def-1 food-2 mor-2", "Через неделю он ушёл ночью, прихватив часть запасов.", "A week later he left in the night with part of the supplies."],
      ["Отказать", "Refuse", 0.8, "", "Солдат уходит, ругаясь.", "The soldier leaves, swearing.", "def-1", "Он вернулся ночью и попытался взломать шлюз.", "He came back at night and tried to break the airlock."]]],
    ["fuel", "Бочка топлива", "В соседнем гараже видели бочку солярки. Идти через радиацию двадцать минут.", "A drum of fuel", "Someone saw a drum of diesel in the next garage. Twenty minutes through radiation.", [
      ["Сходить", "Go for it", 0.6, "power+3", "Бочка на месте, генератор доволен.", "The drum was there; the generator is happy.", "power+1 med-2", "Полбочки донесли, но вылазка далась дорого.", "They carried back half a drum, but the trip cost them dearly."],
      ["Не стоит", "Not worth it", 1, "", "Генератор продолжает работать на том, что есть.", "The generator carries on with what there is."]]],
    ["thief", "Пропажа", "Из склада пропали три банки сгущёнки. Искать вора?", "Theft", "Three tins of condensed milk have gone from the store. Hunt for the thief?", [
      ["Обыскать всех", "Search everyone", 1, "reveal mor-2", "Обыск унизителен, зато кое-что выясняется.", "The search is humiliating, but something comes to light."],
      ["Повесить замок", "Put a lock on it", 1, "food+1", "Замок висит, сгущёнка больше не пропадает.", "The lock is on, and the tins stop disappearing."]]],
    ["letters", "Письма родным", "Предлагают записать послания родным и отправить по радио на всех частотах.", "Letters home", "Someone suggests recording messages to loved ones and broadcasting them on every frequency.", [
      ["Записать", "Record them", 0.7, "mor+3", "Плакали все. Стало легче.", "Everyone cried. It helped.", "mor+1 def-1", "Стало легче, но эфир могли услышать не только родные.", "It helped, but it wasn't only loved ones who might be listening."],
      ["Не тратить заряд", "Save the battery", 1, "power+1", "Аккумуляторы целы. Слова остались несказанными.", "The batteries are full. The words stay unsaid."]]],
    ["extraroom", "Замурованная дверь", "За фальш-стеной нашли замурованную дверь. Вскрыть?", "A bricked-up door", "Behind a false wall there's a bricked-up door. Open it?", [
      ["Вскрыть", "Open it", 0.5, "place+1 food+1", "За дверью — ещё одна жилая комната и ящик тушёнки. Можно принять ещё одного человека!", "Behind it: another bedroom and a crate of stew. There's room for one more person!", "air-2", "За дверью — старая штольня. Тянет холодом и сыростью.", "Behind it: an old mine shaft. Cold, damp air pours in."],
      ["Не трогать", "Leave it alone", 1, "", "Дверь так и остаётся загадкой.", "The door remains a mystery."]]],
    ["census", "Перепись", "Комендант предлагает составить список: кто что умеет. Честно.", "A census", "Someone proposes making a list of who can do what. Honestly.", [
      ["Составить", "Make the list", 1, "reveal mor+1", "Список висит на стене. Кому-то пришлось признаться в неожиданном.", "The list is on the wall. Someone had to admit something unexpected."],
      ["Не надо бумажек", "No paperwork", 1, "", "Каждый сам знает, что умеет. Наверное.", "Everyone knows what they can do. Probably."]]],
    ["vaccine", "Экспериментальная вакцина", "В медблоке нашли коробку с надписью «Экспериментально. Не вскрывать».", "An experimental vaccine", "In the medical bay there's a box marked “Experimental. Do not open.”", [
      ["Вскрыть и привить всех", "Open it and vaccinate everyone", 0.6, "med+2 cure", "Вакцина работает: даже хронические больные чувствуют себя лучше.", "The vaccine works: even the chronically ill feel better.", "sick mor-1", "Побочка: неделя температуры у всех.", "Side effects: a week of fever for everyone."],
      ["Не трогать", "Leave it", 1, "", "Коробка уходит на дальнюю полку.", "The box goes on a high shelf."]]],
    ["generatorvote", "Тишина или свет", "Генератор слишком шумит — снаружи его слышно. Выключать на ночь?", "Silence or light", "The generator is loud — it can be heard outside. Shut it off at night?", [
      ["Выключать", "Shut it off", 1, "def+1 mor-1", "Ночи тёмные и холодные, зато тихие.", "The nights are dark and cold, but quiet."],
      ["Пусть работает", "Keep it running", 0.6, "mor+1", "Тёплые ночи. Никто так и не пришёл.", "Warm nights. Nobody came.", "def-2", "Однажды ночью на шум пришли гости.", "One night, the noise brought visitors."]]],
    ["helicopter", "Вертолёт", "Над бункером кружит вертолёт. Подать сигнал ракетницей?", "A helicopter", "A helicopter circles over the bunker. Fire a flare?", [
      ["Подать сигнал", "Fire the flare", 0.4, "med+2 food+2 mor+2", "Сбросили гуманитарный груз и пообещали вернуться.", "They dropped an aid package and promised to come back.", "def-2 mor-1", "Вертолёт улетел. А ракету видели все в округе.", "The helicopter flew away. And everyone for miles saw the flare."],
      ["Затаиться", "Lie low", 1, "", "Гул затихает вдали.", "The noise fades into the distance."]]],
    ["poker", "Ночной турнир", "Кто-то предлагает разыграть в карты двойную порцию на неделю.", "A night tournament", "Someone suggests playing cards for a double ration for a week.", [
      ["Играем", "Let's play", 0.6, "mor+2", "Весело, честно и без обид.", "Fun, fair and no hard feelings.", "mor-2", "Кто-то жульничал. Теперь двое не разговаривают.", "Someone cheated. Now two people aren't speaking."],
      ["Запретить азартные игры", "Ban gambling", 1, "", "Скука, зато мир.", "Boring, but peaceful."]]],
    ["coffin", "Последняя воля", "Один из пожилых жителей просит: если умрёт — похоронить его снаружи, под деревом.", "A last wish", "An elderly resident asks to be buried outside, under a tree, if they die.", [
      ["Пообещать", "Promise", 1, "mor+2", "Старик улыбается впервые за месяц.", "The old man smiles for the first time in a month."],
      ["Честно отказать", "Refuse honestly", 1, "mor-1 def+1", "Правда горькая, но дверь останется закрытой.", "The truth is bitter, but the door stays shut."]]],
    ["mushrooms", "Грибы в вентиляции", "В вентиляции выросли грибы. Учёный уверен, что съедобные. Почти.", "Mushrooms in the vents", "Mushrooms are growing in the ventilation. The scientist is sure they're edible. Almost.", [
      ["Собрать и съесть", "Pick and eat them", 0.6, "food+2", "Вкусно и сытно! Теперь у вас грибная ферма.", "Tasty and filling! Now you have a mushroom farm.", "sick food-1", "Почти съедобные. Неделя в обнимку с ведром.", "Almost edible. A week spent hugging a bucket."],
      ["Вычистить вентиляцию", "Clean out the vents", 1, "air+1", "Дышать стало легче.", "Breathing gets easier."]]],
    ["neighbours", "Обмен с соседями", "Соседний бункер предлагает обмен: ваш врачебный опыт на их генератор.", "A deal with the neighbours", "The next bunker offers a trade: your medical help for their generator.", [
      ["Согласиться", "Agree", 0.7, "power+3 med-1", "Сделка честная, генератор уже гудит.", "A fair deal; the generator is already humming.", "med-2", "Помощь оказали, а генератор так и не привезли.", "You helped them, and the generator never arrived."],
      ["Отказаться", "Decline", 1, "", "Соседи обиделись, но вы остались при своём.", "The neighbours are offended, but you keep what's yours."]]],
    ["tunnel", "Подземный ход", "Шахтёры нашли ход в соседний бункер. Можно прорыть ещё метр и посмотреть.", "A tunnel", "Someone found a passage towards the next bunker. One more metre of digging to see.", [
      ["Копать", "Dig", 0.5, "food+2 water+1", "Соседний бункер пуст — и полон запасов.", "The next bunker is empty — and full of supplies.", "def-2", "Ход ведёт в логово чего-то живого. Пришлось замуровать в спешке.", "The tunnel leads to the lair of something alive. It had to be sealed in a hurry."],
      ["Засыпать", "Fill it in", 1, "def+1", "Тоннель засыпан. Спите спокойно.", "The tunnel is filled in. Sleep soundly."]]],
    ["confession", "Ночь откровений", "Кто-то предлагает вечер, где каждый расскажет одну тайну.", "A night of secrets", "Someone suggests an evening where everyone tells one secret.", [
      ["Рассказывать", "Tell secrets", 1, "reveal mor+2", "Тайны сблизили. Одну из них теперь знает весь бункер.", "The secrets brought people closer. One of them is now known to the whole bunker."],
      ["У каждого свои тайны", "Keep your secrets", 1, "", "Вечер проходит за чаем и молчанием.", "The evening passes with tea and silence."]]]
  ],
  events: [
    ["quiet", "Тихая неделя", "Ничего не сломалось. Все даже выспались.", "A quiet week", "Nothing broke. Everyone even caught up on sleep.", "mor+1"],
    ["leakfound", "Течь в трубе", "Утром на полу лужа: трубу подлатали, но часть воды ушла.", "A leaking pipe", "A puddle on the floor in the morning: the pipe is patched, but some water is gone.", "water-1"],
    ["stash", "Тайник прежних хозяев", "Под полом нашли ящик консервов с прошлого века.", "The previous owners' stash", "Under the floor: a crate of tins from the last century.", "food+2"],
    ["blackout", "Перебои со светом", "Генератор чихает. Свет приходится экономить.", "Power hiccups", "The generator coughs. You have to save light.", "power-1"],
    ["radioforecast", "Сводка по радио", "Сквозь треск слышно предупреждение о том, что ждёт впереди.", "A radio bulletin", "Through the static comes a warning of what lies ahead.", "peek"],
    ["cough", "Чей-то кашель", "Кто-то кашляет всю ночь. Только бы не заразное.", "Someone's cough", "Someone coughs all night. Let's hope it's not catching.", "sick"],
    ["supplydrop", "Гуманитарный груз", "У входа нашли сброшенный с самолёта контейнер.", "An aid drop", "A container dropped from a plane is found at the entrance.", "med+1 food+1"],
    ["birthday", "День рождения", "У кого-то день рождения. Испекли торт из сухарей.", "A birthday", "It's someone's birthday. A cake made of rusks.", "mor+1"],
    ["ratsnight", "Ночные гости", "Крысы добрались до мешка с крупой.", "Night visitors", "Rats got into a sack of grain.", "food-1"],
    ["lostbag", "Пропажа", "Чьи-то вещи бесследно исчезли. Виноватых нет.", "Something's missing", "Someone's belongings have vanished. No one is to blame.", "bagloss"],
    ["gift", "Странная посылка", "Под дверью коробка с запиской «Пригодится». Внутри — особая карта.", "A strange parcel", "A box outside the door with a note: “You'll need this.” Inside: a special card.", "special"],
    ["filtersclean", "Генеральная уборка", "Все вместе вычистили вентиляцию.", "Spring cleaning", "Everyone cleaned the ventilation together.", "air+1"],
    ["shelling", "Толчки сверху", "Наверху что-то взрывается. С потолка сыплется бетон.", "Tremors above", "Something explodes up above. Concrete crumbles from the ceiling.", "def-1"],
    ["concert", "Концерт", "Вечером устроили концерт. Даже ворчуны подпевали.", "A concert", "There's a concert in the evening. Even the grumblers sing along.", "mor+2"]
  ]
};
if (typeof module !== 'undefined' && module.exports) { module.exports = BK_EVENTS; }
