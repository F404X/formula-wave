const STR = {
  pt: {
    play: 'Correr', garage: 'Garagem', options: 'Opções', back: 'Voltar', resume: 'Continuar',
    restart: 'Reiniciar volta', menu: 'Menu', paused: 'Pausado', lap: 'Volta', best: 'Melhor',
    last: 'Última', invalid: 'VOLTA INVÁLIDA', newBest: 'NOVO RECORDE!', lapDone: 'Volta',
    language: 'Idioma', quality: 'Qualidade', low: 'Baixo', medium: 'Médio', high: 'Alto', ultra: 'Ultra', cls_f1: 'Fórmula', cls_gt: 'Esportivo',
    ghost: 'Fantasma da melhor volta', gyro: 'Inclinar para esterçar', gyroInvert: 'Inverter inclinação', gyroSens: 'Sensibilidade da inclinação', sensHigh: 'Alta', sensMed: 'Média', sensLow: 'Baixa', gyroCal: 'Posição neutra', gyroCalBtn: 'Calibrar agora', touchSize: 'Tamanho dos botões', sizeS: 'Pequeno', sizeM: 'Médio', sizeL: 'Grande', touchTheme: 'Tema dos botões', thClassic: 'Clássico', thNeon: 'Neon', thSolid: 'Sólido', thGhost: 'Invisível', gyroCalDone: 'Posição atual definida como reta.', steerCtl: 'Direção', steerButtons: 'Botões', steerStick: 'Joystick',
    sound: 'Som', fullscreen: 'Tela cheia', on: 'Ligado', off: 'Desligado', track: 'Pista',
    car: 'Carro', primary: 'Cor principal', secondary: 'Cor secundária', trail: 'Rastro',
    statSpeed: 'Velocidade', statAccel: 'Aceleração', statGrip: 'Aderência', statBrake: 'Freio', statMass: 'Peso',
    go: 'VAI!', bestTime: 'Recorde', noTime: 'sem tempo', noRecordEndless: 'Pista infinita · sem recorde',
    hintKeys: 'Setas/WASD dirigir · Espaço freio de mão · R reiniciar · Esc pausa',
    hintTouch: 'Use o celular na horizontal',
    gyro_denied: 'Permissão do sensor negada. Libere "Movimento e orientação" nas configurações do navegador.',
    gyro_insecure: 'O sensor só funciona em HTTPS (site publicado ou npm run dev:mobile).',
    gyro_unsupported: 'Este aparelho/navegador não tem sensor de movimento.',
    gyro_nodata: 'Nenhum dado do sensor recebido.',
    trail_none: 'Nenhum', trail_fire: 'Fogo', trail_rainbow: 'Arco-íris', trail_sparkles: 'Brilhos',
    trail_neon: 'Neon', trail_ice: 'Gelo', trail_electric: 'Elétrico', trail_bubbles: 'Bolhas', trail_hearts: 'Corações',
    title: 'FORMULA WAVE', subtitle: 'Contra o relógio',
    tod: 'Horário', tod_dawn: 'Amanhecer', tod_morning: 'Manhã', tod_afternoon: 'Tarde', tod_sunset: 'Entardecer', tod_night: 'Noite', tod_real: 'Hora real', tod_vapor: 'Vaporwave',
  },
  en: {
    play: 'Race', garage: 'Garage', options: 'Options', back: 'Back', resume: 'Resume',
    restart: 'Restart lap', menu: 'Menu', paused: 'Paused', lap: 'Lap', best: 'Best',
    last: 'Last', invalid: 'LAP INVALID', newBest: 'NEW RECORD!', lapDone: 'Lap',
    language: 'Language', quality: 'Quality', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', cls_f1: 'Formula', cls_gt: 'Sports car',
    ghost: 'Best lap ghost', gyro: 'Tilt to steer', gyroInvert: 'Invert tilt', gyroSens: 'Tilt sensitivity', sensHigh: 'High', sensMed: 'Medium', sensLow: 'Low', gyroCal: 'Neutral position', gyroCalBtn: 'Calibrate now', touchSize: 'Button size', sizeS: 'Small', sizeM: 'Medium', sizeL: 'Large', touchTheme: 'Button theme', thClassic: 'Classic', thNeon: 'Neon', thSolid: 'Solid', thGhost: 'Invisible', gyroCalDone: 'Current position set as straight.', steerCtl: 'Steering', steerButtons: 'Buttons', steerStick: 'Joystick',
    sound: 'Sound', fullscreen: 'Fullscreen', on: 'On', off: 'Off', track: 'Track',
    car: 'Car', primary: 'Main color', secondary: 'Accent color', trail: 'Trail',
    statSpeed: 'Top speed', statAccel: 'Acceleration', statGrip: 'Grip', statBrake: 'Brakes', statMass: 'Weight',
    go: 'GO!', bestTime: 'Record', noTime: 'no time', noRecordEndless: 'Endless road · no record',
    hintKeys: 'Arrows/WASD drive · Space handbrake · R restart · Esc pause',
    hintTouch: 'Hold your phone in landscape',
    gyro_denied: 'Sensor permission denied. Allow "Motion & orientation" in the browser settings.',
    gyro_insecure: 'Tilt only works over HTTPS (published site or npm run dev:mobile).',
    gyro_unsupported: 'This device/browser has no motion sensor.',
    gyro_nodata: 'No sensor data received.',
    trail_none: 'None', trail_fire: 'Fire', trail_rainbow: 'Rainbow', trail_sparkles: 'Sparkles',
    trail_neon: 'Neon', trail_ice: 'Ice', trail_electric: 'Electric', trail_bubbles: 'Bubbles', trail_hearts: 'Hearts',
    title: 'FORMULA WAVE', subtitle: 'Time attack',
    tod: 'Time of day', tod_dawn: 'Dawn', tod_morning: 'Morning', tod_afternoon: 'Afternoon', tod_sunset: 'Sunset', tod_night: 'Night', tod_real: 'Real time', tod_vapor: 'Vaporwave',
  },
};

let lang = 'pt';
export const setLang = (l) => { lang = STR[l] ? l : 'pt'; document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en'; };
export const getLang = () => lang;
export const t = (k) => STR[lang][k] ?? k;
export const tl = (obj) => obj[lang] ?? obj.pt; // localized field from data
export const applyI18n = (root = document) => root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
