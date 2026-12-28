import type { Sport } from "../domain/SportsEvent.ts";

export interface League {
  /** As people call it in Chile. It says the country when other countries have a league with that name. */
  name: string;
  /**
   * What the sources write. Never a name that several countries use, like
   * `Primera Division` or `Championship`. A cup or a phase inside a league is
   * an alias of it, because two different leagues are never the same match.
   */
  aliases: readonly string[];
  /** For women, even when a source does not write it. */
  women?: true;
  /** The age limit, even when a source does not write it. */
  age?: string;
}

const footballLeagues: readonly League[] = [
  // Chile
  {
    name: "Primera División de Chile",
    aliases: [
      "Chile Primera Division",
      "Chilean Primera Division",
      "Liga de Primera",
    ],
  },
  // America
  {
    name: "Primera División de Argentina",
    aliases: [
      "Argentina Superliga",
      "Argentina Liga Profesional",
      "Liga Profesional Argentina",
    ],
  },
  {
    name: "Serie A de Brasil",
    aliases: ["Brazil Série A", "Brasileirão", "Brasileirão Série A"],
  },
  {
    name: "Serie B de Brasil",
    aliases: ["Brazil Série B", "Brasileirão Série B"],
  },
  {
    name: "Primera División de Colombia",
    aliases: ["Colombia Primera Division", "Colombia Primera A"],
  },
  { name: "Liga 1 de Perú", aliases: ["Peru, Liga 1"] },
  { name: "Liga MX", aliases: ["Mexico Liga MX"] },
  { name: "MLS", aliases: ["Major League Soccer", "MLS Cup Playoffs"] },
  {
    name: "Copa Libertadores",
    aliases: ["CONMEBOL Libertadores", "Libertadores"],
  },
  // Spain
  {
    name: "LaLiga",
    aliases: [
      "Spain Primera Division",
      "Spanish Primera Division",
      "Spain LaLiga",
      "Primera División de España",
    ],
  },
  {
    name: "LaLiga 2",
    aliases: ["Spain LaLiga 2", "Segunda División de España"],
  },
  {
    name: "Primera Federación de España",
    aliases: ["Spain 1ª RFEF", "Spain 1ª RFEF G1", "Spain 1ª RFEF G2"],
  },
  {
    name: "Segunda Federación de España",
    aliases: [
      "Spain 2ª RFEF",
      "Spain 2ª RFEF G1",
      "Spain 2ª RFEF G2",
      "Spain 2ª RFEF G3",
      "Spain 2ª RFEF G4",
      "Spain 2ª RFEF G5",
    ],
  },
  {
    name: "Liga F femenina",
    aliases: ["Liga F", "Spain Liga F", "Spain Liga F femenina"],
    women: true,
  },
  // England, Scotland and Wales
  {
    name: "Premier League de Inglaterra",
    aliases: ["English Premier League", "England Premier League", "EPL"],
  },
  {
    name: "Championship de Inglaterra",
    aliases: [
      "English Championship",
      "England Championship",
      "EFL Championship",
    ],
  },
  { name: "FA Cup", aliases: ["English FA Cup", "England FA Cup"] },
  {
    name: "Superliga femenina de Inglaterra",
    aliases: ["WSL", "FA WSL", "English WSL", "Women's Super League"],
    women: true,
  },
  {
    name: "Premiership de Escocia",
    aliases: ["Scottish Premiership", "Scotland Premiership"],
  },
  { name: "Cymru Premier", aliases: ["Wales Cymru Premier"] },
  // Italy
  {
    name: "Serie A de Italia",
    aliases: ["Italy Serie A", "Italian Serie A"],
  },
  {
    name: "Serie B de Italia",
    aliases: ["Italy Serie B", "Italian Serie B"],
  },
  {
    name: "Primavera 1 sub-20 de Italia",
    aliases: ["Primavera 1", "Italy Primavera 1", "Italy Primavera 1 U20"],
    age: "20",
  },
  // Germany
  {
    name: "Bundesliga de Alemania",
    aliases: ["German Bundesliga", "Germany Bundesliga"],
  },
  {
    name: "2. Bundesliga de Alemania",
    aliases: ["2. Bundesliga", "German 2 Bundesliga", "Germany 2. Bundesliga"],
  },
  {
    name: "3. Liga de Alemania",
    aliases: ["Germany 3. Liga", "German 3. Liga", "German Bundesliga 3"],
  },
  {
    name: "Regionalliga de Alemania",
    aliases: ["Germany Regionalliga Bayern", "Germany Regionalliga Nordost"],
  },
  // France
  { name: "Ligue 1 de Francia", aliases: ["France Ligue 1", "French Ligue 1"] },
  { name: "Ligue 2 de Francia", aliases: ["France Ligue 2", "French Ligue 2"] },
  // The rest of Europe
  {
    name: "Bundesliga de Austria",
    aliases: ["Austria Bundesliga", "Austrian Bundesliga"],
  },
  { name: "2. Liga de Austria", aliases: ["Austria 2. Liga"] },
  {
    name: "Premier League de Azerbaiyán",
    aliases: ["Azerbaijan Premier League"],
  },
  {
    name: "Pro League de Bélgica",
    aliases: ["Belgium Pro League", "Belgian Pro League", "Jupiler Pro League"],
  },
  {
    name: "Primera División de Chequia",
    aliases: ["Czech First League", "Czech Chance Liga"],
  },
  {
    name: "Superliga de Dinamarca",
    aliases: ["Denmark Superliga", "Danish Superliga"],
  },
  {
    name: "Eredivisie",
    aliases: ["Netherlands Eredivisie", "Dutch Eredivisie"],
  },
  { name: "Meistriliiga de Estonia", aliases: ["Estonia Meistriliiga"] },
  {
    name: "Superliga de Grecia",
    aliases: ["Greece Super League", "Super League Greece"],
  },
  { name: "Superliga 2 de Grecia", aliases: ["Greece Super League 2"] },
  { name: "NB I de Hungría", aliases: ["Hungary NB I"] },
  { name: "Ekstraklasa", aliases: ["Poland Ekstraklasa"] },
  { name: "I Liga de Polonia", aliases: ["Poland 1 Liga", "Poland I Liga"] },
  { name: "II Liga de Polonia", aliases: ["Poland 2 Liga", "Poland II Liga"] },
  {
    name: "Primeira Liga de Portugal",
    aliases: ["Portugal Primeira Liga", "Liga Portugal"],
  },
  { name: "Taça de Portugal", aliases: [] },
  { name: "Liga 1 de Rumania", aliases: ["Romania Liga 1", "Romania Liga I"] },
  {
    name: "Premier League de Rusia",
    aliases: ["Russia Premier League", "Russian Premier League"],
  },
  {
    name: "Superliga de Serbia",
    aliases: ["Serbia Superliga", "Serbia Super Liga", "Serbian Superliga"],
  },
  {
    name: "Superliga de Suiza",
    aliases: ["Switzerland Super League", "Swiss Super League"],
  },
  {
    name: "Superliga de Turquía",
    aliases: ["Turkish Super Lig", "Turkey Super Lig"],
  },
  { name: "1. Lig de Turquía", aliases: ["Turkey 1. Lig", "Turkish 1. Lig"] },
  // Africa, Asia and Oceania
  {
    name: "Liga de Campeones de la CAF",
    aliases: ["CAF African Champions League", "CAF Champions League"],
  },
  { name: "Copa Confederación de la CAF", aliases: ["CAF Confederation Cup"] },
  { name: "Botola Pro de Marruecos", aliases: ["Morocco Botola Pro"] },
  { name: "Premiership de Sudáfrica", aliases: ["South Africa Premiership"] },
  {
    name: "Liga Profesional Saudí",
    aliases: ["Saudi Professional League", "Saudi Pro League"],
  },
  {
    name: "Stars League de Catar",
    aliases: ["Qatar QSL", "Qatar Stars League"],
  },
  {
    name: "Liga de Emiratos Árabes",
    aliases: ["UAE League", "UAE Pro League"],
  },
  {
    name: "Liga Profesional de Irán",
    aliases: ["Iran Persian Gulf Pro League", "Persian Gulf Pro League"],
  },
  { name: "Premier League de Jordania", aliases: ["Jordan Premier League"] },
  { name: "Superliga de Uzbekistán", aliases: ["Uzbekistan Super League"] },
  { name: "Championship de Indonesia", aliases: ["Indonesia Championship"] },
  { name: "A-League", aliases: ["Australia A League", "A-League Men"] },
  // National teams and world cups
  {
    name: "Copa Intercontinental de la FIFA",
    aliases: ["FIFA Intercontinental Cup"],
  },
  {
    name: "Mundial sub-17",
    aliases: ["FIFA U17 World Cup", "U17 World Cup"],
    age: "17",
  },
  {
    name: "Eliminatorias al Mundial femenino",
    aliases: [
      "FIFA Women's World Cup Qualifying",
      "Women's World Cup Qualification",
    ],
    women: true,
  },
  {
    name: "Amistoso femenino",
    aliases: ["Women's Friendly Match", "Women's International Friendly"],
    women: true,
  },
];

const basketballLeagues: readonly League[] = [
  { name: "NBA", aliases: ["NBA Cup", "NBA Playoffs", "NBA Regular Season"] },
  { name: "NCAA", aliases: ["College Basketball", "NCAA Basketball"] },
  {
    name: "Clasificatorias al Mundial de Básquetbol",
    aliases: ["World Cup Q", "World Cup Europe Q"],
  },
  { name: "NBB de Brasil", aliases: ["Brazil NBB"] },
  { name: "LNB de Francia", aliases: ["France LNB"] },
  { name: "TBL de Turquía", aliases: ["Turkey TBL"] },
  {
    name: "Liga Femenina de España",
    aliases: ["Spain Liga Femenina"],
    women: true,
  },
  {
    name: "NB I A femenina de Hungría",
    aliases: ["Hungary Women's NB I A"],
    women: true,
  },
  {
    name: "KBSL femenina de Turquía",
    aliases: ["Turkey Women's KBSL"],
    women: true,
  },
];

const handballLeagues: readonly League[] = [
  {
    name: "Europeo femenino de Balonmano",
    aliases: ["Women's EHF Euro", "Women's European Championship"],
    women: true,
  },
  { name: "Extraliga de Eslovaquia", aliases: ["Slovakia Extraliga"] },
];

/** Each sport apart, because `NCAA` or `Serie A` exist in several. */
export const leaguesBySport: Readonly<
  Partial<Record<Sport, readonly League[]>>
> = {
  football: footballLeagues,
  basketball: basketballLeagues,
  handball: handballLeagues,
  "american-football": [
    { name: "NFL", aliases: ["NFL Playoffs", "NFL Regular Season"] },
    { name: "NCAA", aliases: ["College Football", "NCAA Football"] },
  ],
  "ice-hockey": [
    { name: "NHL", aliases: ["NHL Playoffs", "NHL Regular Season"] },
    { name: "Liga de Polonia", aliases: ["Poland League"] },
    { name: "Maxa liga de Chequia", aliases: ["Czechia Maxa liga"] },
  ],
  tennis: [
    { name: "Copa Davis", aliases: ["Davis Cup"] },
    { name: "ATP Finals", aliases: ["ATP Finals Turin"] },
  ],
  volleyball: [
    { name: "Volley League de Grecia", aliases: ["Greece Volley League"] },
  ],
};
