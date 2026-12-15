import type { ViewerWords } from './words'

/**
 * THE GARMENT PAGE'S OWN WORDS IN RUSSIAN (owner, 2026-11-16). Loaded only by a Russian page, in
 * its own chunk (`lib/ru.ts`), so an English visitor never downloads them. Notes on the choices
 * are in `words.ts`.
 */
export const WORDS_RU: ViewerWords = {
  retiredNotice:
    'Расцветка, указанная на вашей бирке, больше не производится. На этой странице показана ' +
    'текущая основная расцветка этого изделия.',
  moreBelow: 'Ниже ещё',
  contactNumber: '\u211604 · Начнём разговор',
  contactBarLabel: 'Контакты',
  emailUs: 'Написать на почту',
  whatsappUs: 'Написать в\u00a0WhatsApp',
  developWith: ['Разработаем это ', 'вместе'],
  filledIn: () =>
    'Мы уже указали артикул и\u00a0расцветку этого изделия. Добавьте название компании, рынок и\u00a0нужное количество\u00a0— и\u00a0отправьте.',
  askAbout: () => 'Спросить об этом изделии',
  moreFromCategory: '№03 · Ещё из этой категории',
  moreIn: (category) => ['Ещё: ', category, ' в\u00a03D.'],
  seeAllIn3d: (category) => `Все модели категории «${category.trim()}» в\u00a03D`,
  customisationNumber: '№02 · Разработка под ваш бренд',
  fromIdeaTo: ['ОТ ИДЕИ ДО ', 'производства'],
  customisationIntro:
    'Пришлите готовый дизайн, техпакет, макет, референс или просто идею. Вместе с\u00a0вами мы превратим это в\u00a0изделие, готовое к\u00a0производству.',
  howWeBuild: 'Как мы создаём ваше изделие',
  developmentReference:
    'Это базовая модель для разработки, а\u00a0не\u00a0готовый товар со\u00a0склада. Мы можем изменить ткань, цвет, посадку, фурнитуру, брендинг и\u00a0функциональные детали под ваш бренд.',
  readMore: 'Читать дальше',
  readLess: 'Свернуть',
  colourwayCount: 'РАСЦВЕТКА',
  colourwaysAreExamples:
    'Эти расцветки\u00a0— примеры. Мы воспроизведём ваши собственные цвета по\u00a0вашим требованиям.',
  colourways: 'Расцветки',
  selectColourway: 'Выбор расцветки',
  cameraPositions: 'Ракурсы',
  cameraViews: { front: 'спереди', back: 'сзади', side: 'сбоку' },
  inspectionControls: 'Управление масштабом и положением модели',
  resetView: 'Сбросить ракурс',
  move: 'Двигать',
  moveControls: 'Управление поворотом и сдвигом',
  rotateControls: 'Поворот',
  rotateSubtitle: 'Вращать 3D-модель',
  rotateUp: 'Повернуть вверх',
  rotateDown: 'Повернуть вниз',
  rotateLeft: 'Повернуть влево',
  rotateRight: 'Повернуть вправо',
  panControls: 'Сдвиг',
  panSubtitle: 'Сместить кадр',
  announceZoomedIn: 'Масштаб увеличен.',
  announceZoomedOut: 'Масштаб уменьшен.',
  announceZoomReset: 'Масштаб сброшен.',
  announceViewReset: 'Ракурс сброшен.',
  announceRotatedUp: 'Повёрнуто вверх.',
  announceRotatedDown: 'Повёрнуто вниз.',
  announceRotatedLeft: 'Повёрнуто влево.',
  announceRotatedRight: 'Повёрнуто вправо.',
  announcePannedUp: 'Сдвинуто вверх.',
  announcePannedDown: 'Сдвинуто вниз.',
  announcePannedLeft: 'Сдвинуто влево.',
  announcePannedRight: 'Сдвинуто вправо.',
  announceHdColour: (colour, position, total) =>
    `Расцветка ${colour}, ${position} из\u00a0${total}.`,
  couldNotConnect:
    'Не удалось загрузить 3D-просмотр. Попробуйте ещё раз или посмотрите изображение.',
  loadNotice:
    '3D-просмотр недоступен. Цвета, ткань и\u00a0характеристики на\u00a0этой странице верны, и\u00a0вы по-прежнему можете отправить запрос ниже.',
  comingSoonNotice:
    '3D-просмотр этого изделия скоро появится. Изображение, цвета, ткань и\u00a0характеристики на\u00a0этой странице верны, и\u00a0вы можете отправить запрос ниже.',
  stallNotice:
    '3D-модель перестала загружаться. Нажмите «ЗАГРУЗИТЬ 3D СНОВА» или зайдите позже. Цвета, ткань и\u00a0характеристики на\u00a0этой странице верны, и\u00a0вы по-прежнему можете отправить запрос ниже.',
  variantNotice:
    '3D-модель не\u00a0может показать эту расцветку, поэтому сейчас показана предыдущая. Название цвета, ткань и\u00a0характеристики на\u00a0этой странице относятся к\u00a0выбранной вами расцветке.',
  try3dAgain: 'ЗАГРУЗИТЬ 3D СНОВА',
  productReference: '3D-модель изделия',
  preloader: { sentence: 'Загружаем 3D-модель изделия.', label: '[ 3D-МОДЕЛЬ ИЗДЕЛИЯ ]' },
  productPicture: 'Изображение изделия',
  interactiveReference: 'Интерактивная 3D-модель изделия',
  viewInYourSpace: 'Посмотреть в своём пространстве',
  studioRenderAlt: (name, colour) => `${name}, расцветка ${colour}: студийный рендер`,
  garmentInColour: (name, colour) => `${name}, расцветка ${colour}`,
  filmCaption: (name, colour) => `${name}, расцветка ${colour}: обзор 360°`,
  filmPlay: 'Воспроизвести',
  filmPause: 'Пауза',
  filmWatchLink: 'Смотреть на отдельной странице',
  rotate: 'Повернуть',
  hintTouch: 'ПОТЯНИТЕ, ЧТОБЫ ПОВЕРНУТЬ · ДВУМЯ ПАЛЬЦАМИ\u00a0— МАСШТАБ',
  hintPointer: 'ПОТЯНИТЕ, ЧТОБЫ ПОВЕРНУТЬ · КОЛЁСИКО МЫШИ\u00a0— МАСШТАБ',
  downloadRetrying: (attempt, max) => `ЗАГРУЗКА ПРЕРВАЛАСЬ · ПРОБУЕМ СНОВА (${attempt} ИЗ ${max})`,
  announceShowingPicture: (name, colour) =>
    `Показан студийный рендер: ${name}, расцветка ${colour}.`,
  announceDownloadDone: 'Загрузка завершена. Готовим интерактивную 3D-модель.',
  announceDownloadStopped: (attempt, max) =>
    `Загрузка прервалась. Пробуем снова: ${attempt} из\u00a0${max}.`,
  announceLoading: 'Загружаем интерактивную 3D-модель.',
  announceLoadingPercent: (percent) => `Загружаем интерактивную 3D-модель: ${percent}\u00a0%.`,
  announceShowing: (name, colour) => `Показано: ${name}, расцветка ${colour}.`,
  keyboardHelp:
    'Чтобы повернуть модель, потяните её, нажимайте клавиши со\u00a0стрелками или используйте кнопки поворота и\u00a0сдвига. Чтобы изменить масштаб, прокрутите колесо мыши, сведите или разведите пальцы, нажмите Page Up и\u00a0Page Down либо используйте кнопки масштаба.',
  labelNoConnection: '[ НЕТ СВЯЗИ ]',
  labelUnavailableNow: '[ ВРЕМЕННО НЕДОСТУПНО ]',
  labelPageError: '[ ОШИБКА СТРАНИЦЫ ]',
  labelReferenceUnavailable: '[ МОДЕЛЬ НЕДОСТУПНА ]',
  headingOffline: 'Нет подключения к\u00a0интернету',
  headingDidNotLoad: 'Изделие не\u00a0загрузилось',
  headingPageError: 'На этой странице произошла ошибка',
  headingNoLongerLive: 'Это изделие больше не\u00a0показывается',
  bodyOffline:
    'Страница никуда не\u00a0делась: просто у\u00a0устройства сейчас нет связи. Она загрузится сама, как только сигнал вернётся.',
  bodyDidNotLoad:
    'Ничего не\u00a0снято с\u00a0производства: нам просто не\u00a0удалось сейчас загрузить изделие. Попробуйте ещё раз чуть позже.',
  bodyPageError:
    'Ничего не\u00a0снято с\u00a0производства: изделие на\u00a0месте, но\u00a0страница перестала работать. Перезагрузите её или напишите нашей команде\u00a0— мы пришлём вам 3D-модель изделия.',
  bodyNoLongerLive:
    'QR-код с\u00a0вашей бирки ведёт к\u00a0изделию, которое мы здесь больше не\u00a0показываем. Посмотрите актуальные модели в\u00a03D или напишите нашей команде, что вы искали,\u00a0— мы пришлём вам актуальную 3D-модель.',
  trying: 'Пробуем…',
  tryAgain: 'Попробовать снова',
  seeProductsIn3d: 'Смотреть изделия в\u00a03D',
  hdFailed:
    'Изображение во\u00a0весь экран не\u00a0загрузилось. Перезагрузите страницу, чтобы попробовать снова.',
  // Starts with the words the button shows, "HD РЕНДЕР" (WCAG 2.5.3, audit 2026-11-28): it was
  // "HD-изображение, …", so a voice user saying what they saw matched nothing.
  hdImageName: (name, colour) => `HD рендер, студийное изображение: ${name}, расцветка ${colour}`,
  fullScreenName: (name, colour) =>
    `Во\u00a0весь экран, студийный рендер: ${name}, расцветка ${colour}`,
  viewIn3d: 'Смотреть в\u00a03D',
  viewIn3dLabel: 'СМОТРЕТЬ В ',
  fullLabel: ['ВО\u00a0ВЕСЬ ЭКРАН', ''],
  hdLabelMore: ' РЕНДЕР',
  close: 'Закрыть',
  noteLabel: '[ ПРИМЕЧАНИЕ ]',
  closeRender: 'Закрыть студийный рендер',
  renderHelp:
    'Студийный 3D-рендер, а\u00a0не\u00a0фотография. Чтобы изменить масштаб, сведите пальцы, дважды коснитесь, прокрутите колёсико мыши или используйте кнопки масштаба; чтобы сдвинуть изображение, потяните его или используйте кнопки сдвига.',
  zoomPanControls: 'Управление масштабом и сдвигом',
  zoomIn: 'Увеличить',
  zoomOut: 'Уменьшить',
  zoomReset: 'Сбросить масштаб',
  panUp: 'Сдвинуть вверх',
  panDown: 'Сдвинуть вниз',
  panLeft: 'Сдвинуть влево',
  panRight: 'Сдвинуть вправо',
  dialogName: (name, colour) => `Студийный рендер: ${name}, расцветка ${colour}`,
  useArrows: ' Смахните или используйте стрелки, чтобы листать другие расцветки.',
  loadingHd: 'ЗАГРУЖАЕМ HD-РЕНДЕР',
  previousColour: (colour) => `Предыдущая расцветка: ${colour}`,
  nextColour: (colour) => `Следующая расцветка: ${colour}`,
  almostReady: 'Почти готово',
  timeLeft: {
    estimating: 'Оцениваем время',
    almostDone: 'Почти загружено',
    secondsLeft: 'Осталось несколько секунд',
    aboutMin: (minutes) => `Осталось около ${minutes}\u00a0мин`,
    aboutSec: (seconds) => `Осталось около ${seconds}\u00a0с`,
  },
  preparing: 'Подготовка',
  working: 'Загрузка',
  preparingEllipsis: 'Готовим…',
  mbDownloaded: (mb) => `Загружено ${mb}\u00a0МБ`,
  mbDone: (mb) => `Загружено ${mb}\u00a0МБ`,
  mbLeft: (mb) => `Осталось ${mb}\u00a0МБ`,
  modelDownload: 'Загрузка 3D-модели',
  reloadPage: 'Перезагрузить страницу',
  waitingForConnection: 'Ждём подключения…',
  offlineReloadNote:
    'Нет подключения к\u00a0интернету. Кнопка снова заработает, как только появится сигнал.',
  breadcrumb: 'Навигационная цепочка',
  home: 'Главная',
  products: 'Продукция',
  pictureFailed: 'Изображение не\u00a0загрузилось.',
  tryPictureAgain: 'ПОВТОРИТЬ ЗАГРУЗКУ',
}
