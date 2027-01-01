import type { Sport } from "../domain/SportsEvent.ts";

export interface League {
  /** As people call it in Chile, without its country. Other countries may have a league with this name. */
  name: string;
  /** As `leagueCountry` of an event. Absent when the league is international. */
  country?: string;
  /**
   * What the sources write, when it can only mean this league: never a name
   * that several countries use, like `Primera Division` or `Championship`. The
   * bare name is here too when it is that clear, like `LaLiga`, or when in Chile
   * it means only one of them, like `Champions League`. A cup or a phase inside
   * a league is an alias of it, because two different leagues are never the same
   * match.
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
    name: "Primera División",
    country: "CL",
    aliases: [
      "Primera División de Chile",
      "Chile Primera Division",
      "Chilean Primera Division",
      "Liga de Primera",
    ],
  },
  {
    name: "Primera B",
    country: "CL",
    aliases: [
      "Primera B de Chile",
      "Chile Primera B",
      "Chilean Primera B",
      "Chile Liga de Ascenso",
    ],
  },
  {
    name: "Copa Chile",
    country: "CL",
    aliases: ["Copa Chile", "Chile Cup", "Chilean Cup"],
  },
  // America
  {
    name: "Primera División",
    country: "AR",
    aliases: [
      "Primera División de Argentina",
      "Argentina Superliga",
      "Argentina Liga Profesional",
      "Liga Profesional Argentina",
    ],
  },
  {
    name: "Serie A",
    country: "BR",
    aliases: [
      "Serie A de Brasil",
      "Brazil Série A",
      "Brasileirão",
      "Brasileirão Série A",
    ],
  },
  {
    name: "Serie B",
    country: "BR",
    aliases: ["Serie B de Brasil", "Brazil Série B", "Brasileirão Série B"],
  },
  {
    name: "Primera División",
    country: "CO",
    aliases: [
      "Primera División de Colombia",
      "Colombia Primera Division",
      "Colombia Primera A",
    ],
  },
  {
    name: "Liga 1",
    country: "PE",
    aliases: ["Liga 1 de Perú", "Peru, Liga 1"],
  },
  {
    name: "Primera División",
    country: "PY",
    aliases: [
      "Primera División de Paraguay",
      "Paraguay Primera Division",
      "Paraguayan Primera Division",
      "Copa de Primera",
    ],
  },
  {
    name: "Primera División",
    country: "UY",
    aliases: [
      "Primera División de Uruguay",
      "Uruguay Primera Division",
      "Uruguayan Primera Division",
      "Liga AUF Uruguaya",
    ],
  },
  { name: "Liga MX", country: "MX", aliases: ["Liga MX", "Mexico Liga MX"] },
  {
    name: "MLS",
    country: "US",
    aliases: ["MLS", "Major League Soccer", "MLS Cup Playoffs"],
  },
  {
    name: "Copa Libertadores",
    aliases: ["CONMEBOL Libertadores", "Libertadores"],
  },
  {
    name: "Copa Sudamericana",
    aliases: ["CONMEBOL Sudamericana", "Sudamericana"],
  },
  // Spain
  {
    name: "LaLiga",
    country: "ES",
    aliases: [
      "LaLiga",
      "Spain Primera Division",
      "Spanish Primera Division",
      "Spain LaLiga",
      "Primera División de España",
    ],
  },
  {
    name: "LaLiga 2",
    country: "ES",
    aliases: ["LaLiga 2", "Spain LaLiga 2", "Segunda División de España"],
  },
  {
    name: "Primera Federación",
    country: "ES",
    aliases: [
      "Primera Federación de España",
      "Spain 1ª RFEF",
      "Spain 1ª RFEF G1",
      "Spain 1ª RFEF G2",
    ],
  },
  {
    name: "Segunda Federación",
    country: "ES",
    aliases: [
      "Segunda Federación de España",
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
    country: "ES",
    aliases: [
      "Liga F femenina",
      "Liga F",
      "Spain Liga F",
      "Spain Liga F femenina",
    ],
    women: true,
  },
  {
    name: "Copa del Rey",
    country: "ES",
    aliases: ["Copa del Rey", "Spain Copa del Rey", "Spanish Copa del Rey"],
  },
  // England, Scotland and Wales
  {
    name: "Premier League",
    country: "GB-ENG",
    aliases: [
      "Premier League de Inglaterra",
      "English Premier League",
      "England Premier League",
      "EPL",
    ],
  },
  {
    name: "Championship",
    country: "GB-ENG",
    aliases: [
      "Championship de Inglaterra",
      "English Championship",
      "England Championship",
      "EFL Championship",
    ],
  },
  {
    name: "FA Cup",
    country: "GB-ENG",
    aliases: ["FA Cup", "English FA Cup", "England FA Cup"],
  },
  {
    name: "EFL Cup",
    country: "GB-ENG",
    aliases: [
      "EFL Cup",
      "English EFL Cup",
      "England EFL Cup",
      "Carabao Cup",
      "English League Cup",
    ],
  },
  {
    name: "Superliga femenina",
    country: "GB-ENG",
    aliases: [
      "Superliga femenina de Inglaterra",
      "WSL",
      "FA WSL",
      "English WSL",
    ],
    women: true,
  },
  {
    name: "Premiership",
    country: "GB-SCT",
    aliases: [
      "Premiership de Escocia",
      "Scottish Premiership",
      "Scotland Premiership",
    ],
  },
  {
    name: "Cymru Premier",
    country: "GB-WLS",
    aliases: ["Cymru Premier", "Wales Cymru Premier"],
  },
  // Italy
  {
    name: "Serie A",
    country: "IT",
    aliases: ["Serie A de Italia", "Italy Serie A", "Italian Serie A"],
  },
  {
    name: "Serie B",
    country: "IT",
    aliases: ["Serie B de Italia", "Italy Serie B", "Italian Serie B"],
  },
  {
    name: "Primavera 1 sub-20",
    country: "IT",
    aliases: [
      "Primavera 1 sub-20 de Italia",
      "Primavera 1",
      "Italy Primavera 1",
      "Italy Primavera 1 U20",
    ],
    age: "20",
  },
  {
    name: "Copa Italia",
    country: "IT",
    aliases: [
      "Copa Italia",
      "Coppa Italia",
      "Italy Coppa Italia",
      "Italian Cup",
    ],
  },
  // Germany
  {
    name: "Bundesliga",
    country: "DE",
    aliases: [
      "Bundesliga de Alemania",
      "German Bundesliga",
      "Germany Bundesliga",
    ],
  },
  {
    name: "2. Bundesliga",
    country: "DE",
    aliases: [
      "2. Bundesliga de Alemania",
      "2. Bundesliga",
      "German 2 Bundesliga",
      "Germany 2. Bundesliga",
    ],
  },
  {
    name: "3. Liga",
    country: "DE",
    aliases: [
      "3. Liga de Alemania",
      "Germany 3. Liga",
      "German 3. Liga",
      "German Bundesliga 3",
    ],
  },
  {
    name: "Regionalliga",
    country: "DE",
    aliases: [
      "Regionalliga de Alemania",
      "Germany Regionalliga Bayern",
      "Germany Regionalliga Nordost",
    ],
  },
  {
    name: "DFB-Pokal",
    country: "DE",
    aliases: [
      "DFB-Pokal",
      "Germany DFB Pokal",
      "German DFB Pokal",
      "German Cup",
    ],
  },
  // France
  {
    name: "Ligue 1",
    country: "FR",
    aliases: ["Ligue 1 de Francia", "France Ligue 1", "French Ligue 1"],
  },
  {
    name: "Ligue 2",
    country: "FR",
    aliases: ["Ligue 2 de Francia", "France Ligue 2", "French Ligue 2"],
  },
  {
    name: "Copa de Francia",
    country: "FR",
    aliases: [
      "Copa de Francia",
      "Coupe de France",
      "France Coupe de France",
      "French Cup",
    ],
  },
  // Europe. Other continents have a Champions League too, but in Chile the bare
  // name means this one. If a source means another one, the worst case is a
  // duplicate, because two known leagues that differ are never merged.
  { name: "UEFA Champions League", aliases: ["Champions League"] },
  { name: "UEFA Europa League", aliases: ["Europa League"] },
  {
    name: "UEFA Conference League",
    aliases: [
      "Conference League",
      "UEFA Europa Conference League",
      "Europa Conference League",
    ],
  },
  // The rest of Europe
  {
    name: "Bundesliga",
    country: "AT",
    aliases: [
      "Bundesliga de Austria",
      "Austria Bundesliga",
      "Austrian Bundesliga",
    ],
  },
  {
    name: "2. Liga",
    country: "AT",
    aliases: ["2. Liga de Austria", "Austria 2. Liga"],
  },
  {
    name: "Premier League",
    country: "AZ",
    aliases: ["Premier League de Azerbaiyán", "Azerbaijan Premier League"],
  },
  {
    name: "Pro League",
    country: "BE",
    aliases: [
      "Pro League de Bélgica",
      "Belgium Pro League",
      "Belgian Pro League",
      "Jupiler Pro League",
    ],
  },
  {
    name: "Primera División",
    country: "CZ",
    aliases: [
      "Primera División de Chequia",
      "Czech First League",
      "Czech Chance Liga",
    ],
  },
  {
    name: "Superliga",
    country: "DK",
    aliases: [
      "Superliga de Dinamarca",
      "Denmark Superliga",
      "Danish Superliga",
    ],
  },
  {
    name: "Eredivisie",
    country: "NL",
    aliases: ["Eredivisie", "Netherlands Eredivisie", "Dutch Eredivisie"],
  },
  {
    name: "Meistriliiga",
    country: "EE",
    aliases: ["Meistriliiga de Estonia", "Estonia Meistriliiga"],
  },
  {
    name: "Superliga",
    country: "GR",
    aliases: [
      "Superliga de Grecia",
      "Greece Super League",
      "Super League Greece",
    ],
  },
  {
    name: "Superliga 2",
    country: "GR",
    aliases: ["Superliga 2 de Grecia", "Greece Super League 2"],
  },
  { name: "NB I", country: "HU", aliases: ["NB I de Hungría", "Hungary NB I"] },
  {
    name: "Ekstraklasa",
    country: "PL",
    aliases: ["Ekstraklasa", "Poland Ekstraklasa"],
  },
  {
    name: "I Liga",
    country: "PL",
    aliases: ["I Liga de Polonia", "Poland 1 Liga", "Poland I Liga"],
  },
  {
    name: "II Liga",
    country: "PL",
    aliases: ["II Liga de Polonia", "Poland 2 Liga", "Poland II Liga"],
  },
  {
    name: "Primeira Liga",
    country: "PT",
    aliases: [
      "Primeira Liga de Portugal",
      "Portugal Primeira Liga",
      "Liga Portugal",
    ],
  },
  { name: "Taça de Portugal", country: "PT", aliases: ["Taça de Portugal"] },
  {
    name: "Liga 1",
    country: "RO",
    aliases: ["Liga 1 de Rumania", "Romania Liga 1", "Romania Liga I"],
  },
  {
    name: "Premier League",
    country: "RU",
    aliases: [
      "Premier League de Rusia",
      "Russia Premier League",
      "Russian Premier League",
    ],
  },
  {
    name: "Superliga",
    country: "RS",
    aliases: [
      "Superliga de Serbia",
      "Serbia Superliga",
      "Serbia Super Liga",
      "Serbian Superliga",
    ],
  },
  {
    name: "Superliga",
    country: "CH",
    aliases: [
      "Superliga de Suiza",
      "Switzerland Super League",
      "Swiss Super League",
    ],
  },
  {
    name: "Superliga",
    country: "TR",
    aliases: ["Superliga de Turquía", "Turkish Super Lig", "Turkey Super Lig"],
  },
  {
    name: "1. Lig",
    country: "TR",
    aliases: ["1. Lig de Turquía", "Turkey 1. Lig", "Turkish 1. Lig"],
  },
  // Africa, Asia and Oceania
  {
    name: "Liga de Campeones de la CAF",
    aliases: ["CAF African Champions League", "CAF Champions League"],
  },
  { name: "Copa Confederación de la CAF", aliases: ["CAF Confederation Cup"] },
  {
    name: "Botola Pro",
    country: "MA",
    aliases: ["Botola Pro de Marruecos", "Morocco Botola Pro"],
  },
  {
    name: "Premiership",
    country: "ZA",
    aliases: ["Premiership de Sudáfrica", "South Africa Premiership"],
  },
  {
    name: "Pro League",
    country: "SA",
    aliases: [
      "Liga Profesional Saudí",
      "Saudi Professional League",
      "Saudi Pro League",
    ],
  },
  {
    name: "Stars League",
    country: "QA",
    aliases: ["Stars League de Catar", "Qatar QSL", "Qatar Stars League"],
  },
  {
    name: "Pro League",
    country: "AE",
    aliases: ["Liga de Emiratos Árabes", "UAE League", "UAE Pro League"],
  },
  {
    name: "Persian Gulf Pro League",
    country: "IR",
    aliases: [
      "Liga Profesional de Irán",
      "Iran Persian Gulf Pro League",
      "Persian Gulf Pro League",
    ],
  },
  {
    name: "Pro League",
    country: "JO",
    aliases: ["Premier League de Jordania", "Jordan Premier League"],
  },
  {
    name: "Superliga",
    country: "UZ",
    aliases: ["Superliga de Uzbekistán", "Uzbekistan Super League"],
  },
  {
    name: "Championship",
    country: "ID",
    aliases: ["Championship de Indonesia", "Indonesia Championship"],
  },
  {
    name: "A-League",
    country: "AU",
    aliases: ["A-League", "Australia A League", "A-League Men"],
  },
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
  {
    name: "NBA",
    country: "US",
    aliases: [
      "NBA",
      "USA NBA",
      "NBA Cup",
      "NBA Playoffs",
      "NBA Regular Season",
    ],
  },
  {
    name: "NCAA",
    country: "US",
    aliases: ["NCAA", "College Basketball", "NCAA Basketball"],
  },
  {
    name: "Clasificatorias al Mundial de Básquetbol",
    aliases: ["World Cup Q", "World Cup Europe Q"],
  },
  { name: "NBB", country: "BR", aliases: ["NBB de Brasil", "Brazil NBB"] },
  { name: "LNB", country: "FR", aliases: ["LNB de Francia", "France LNB"] },
  { name: "TBL", country: "TR", aliases: ["TBL de Turquía", "Turkey TBL"] },
  {
    name: "Liga Femenina",
    country: "ES",
    aliases: ["Liga Femenina de España", "Spain Liga Femenina"],
    women: true,
  },
  {
    name: "NB I A femenina",
    country: "HU",
    aliases: ["NB I A femenina de Hungría", "Hungary Women's NB I A"],
    women: true,
  },
  {
    name: "KBSL femenina",
    country: "TR",
    aliases: ["KBSL femenina de Turquía", "Turkey Women's KBSL"],
    women: true,
  },
];

const handballLeagues: readonly League[] = [
  {
    name: "Europeo femenino de Balonmano",
    aliases: ["Women's EHF Euro", "Women's European Championship"],
    women: true,
  },
  {
    name: "Extraliga",
    country: "SK",
    aliases: ["Extraliga de Eslovaquia", "Slovakia Extraliga"],
  },
];

/** Each sport apart, because `NCAA` or `Serie A` exist in several. */
export const leaguesBySport: Readonly<
  Partial<Record<Sport, readonly League[]>>
> = {
  football: footballLeagues,
  basketball: basketballLeagues,
  handball: handballLeagues,
  "american-football": [
    {
      name: "NFL",
      country: "US",
      aliases: ["NFL", "USA NFL", "NFL Playoffs", "NFL Regular Season"],
    },
    {
      name: "NCAA",
      country: "US",
      aliases: ["NCAA", "NCAAF", "College Football", "NCAA Football"],
    },
  ],
  baseball: [
    {
      name: "MLB",
      country: "US",
      aliases: [
        "MLB",
        "Major League Baseball",
        "MLB Playoffs",
        "MLB Regular Season",
        "MLB World Series",
      ],
    },
  ],
  "ice-hockey": [
    {
      name: "NHL",
      country: "US",
      aliases: ["NHL", "NHL Hockey", "NHL Playoffs", "NHL Regular Season"],
    },
    {
      name: "Polska Hokej Liga",
      country: "PL",
      aliases: ["Liga de Polonia", "Poland League"],
    },
    {
      name: "Maxa liga",
      country: "CZ",
      aliases: ["Maxa liga de Chequia", "Czechia Maxa liga"],
    },
  ],
  tennis: [
    { name: "Copa Davis", aliases: ["Davis Cup"] },
    {
      name: "Billie Jean King Cup femenina",
      aliases: ["Billie Jean King Cup", "BJK Cup"],
      women: true,
    },
    { name: "ATP Finals", aliases: ["ATP Finals Turin"] },
  ],
  volleyball: [
    {
      name: "Volley League",
      country: "GR",
      aliases: ["Volley League de Grecia", "Greece Volley League"],
    },
  ],
};
