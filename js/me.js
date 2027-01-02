// Everything about me on the page, to edit by hand. Save, reload, done.
export const ME = {
  // My Discord user ID, for the section "Now". It only works while I'm in Lanyard's Discord server.
  discordId: '564190420012236801',

  // What "Now" may show: true or false.
  now: {
    status: true,           // around, offline or asleep
    apps: true,             // the programs below, and "using ..."
    games: true,            // and being live
    music: true,            // Spotify
    weather: true,
    tiles: true,            // the metal floor with my GitHub year in it
  },

  // The big sentence in "Now". Every line comes after "VeeBee is"; {name} becomes the name of the game, song or program.
  // If several are true, the first one in this list counts.
  doing: {
    live: 'live on Twitch',
    game: 'playing {name}',
    // Programs by their name in Discord. Add names to a line, or a new line.
    apps: [
      {
        says: 'coding',
        names: ['Visual Studio Code', 'Visual Studio Code - Insiders', 'Code', 'VSCodium', 'Cursor', 'Windsurf', 'Zed', 'Visual Studio',
          'Sublime Text', 'Notepad++', 'Neovim', 'Vim', 'IntelliJ IDEA', 'WebStorm', 'PyCharm', 'Rider', 'CLion', 'PhpStorm', 'Android Studio'],
      },
      { says: 'building a game', names: ['Roblox Studio'] },
      { says: 'making something in Blender', names: ['Blender'] },
    ],
    other: 'using {name}',  // any other program
    music: 'listening to {name}',
    nothing: 'around',      // Discord is open, nothing is running
    offline: 'offline',
    asleep: 'probably asleep',   // offline between 01:00 and 09:00
  },

  // Folders in VS Code that "Working on ..." may name. Any other folder is never mentioned.
  projects: ['veebee-site'],

  // Where the links go.
  links: {
    discord: 'https://discord.veebee.cc',
    twitch: 'https://twitch.tv/veebee1x',
    youtube: 'https://www.youtube.com/@vbx',
    github: 'https://github.com/VeeBee1x',
    roblox: 'https://www.roblox.com/users/95127932/profile',
    steam: 'https://steamcommunity.com/id/veebee1x/',
    organization: 'https://vbx.media',   // in the footer
  },

  // My scores. null = not shown.
  scores: {
    aim: null,              // hits in one round of Aim, for example 31
  },

  // My CS2 skins in Loadout, up to 5, in the order of their places: top left, top right, middle left, middle right,
  // bottom left. steam: the full name on the Steam market, with its wear; file: any short name.
  // After a change: put a picture in front of plain green in tools/skins/<file>.png and run node tools/skin-pictures.mjs
  // counter: only with StatTrak. Where its display is in the picture without the green around it: left, top, width,
  // height (parts of the picture), and how much it leans. The number itself is in assets/skins/stattrak.json.
  skins: [
    { name: 'AK-47 | The Empress', steam: 'StatTrak™ AK-47 | The Empress (Field-Tested)', file: 'ak-empress', counter: [0.4417, 0.2774, 0.0414, 0.0365, 0.032] },
    { name: 'M4A1-S | Chantico\'s Fire', steam: 'M4A1-S | Chantico\'s Fire (Field-Tested)', file: 'm4-chantico' },
    { name: 'Butterfly Knife | Lore', steam: '★ Butterfly Knife | Lore (Minimal Wear)', file: 'butterfly-lore' },
    { name: 'Sport Gloves | Occult', steam: '★ Sport Gloves | Occult (Field-Tested)', file: 'gloves-occult' },
    { name: 'Desert Eagle | Code Red', steam: 'StatTrak™ Desert Eagle | Code Red (Battle-Scarred)', file: 'deagle-code-red', counter: [0.3083, 0.341, 0.1344, 0.0622, 0] },
  ],

  // My own Roblox games, shown in Loadout. Empty: nothing shows. For example:
  // { name: 'My game', link: 'https://www.roblox.com/games/123' },
  robloxGames: [],

  // The garage, in this order. A new car: put its .car file in assets/cars and add an entry.
  // credit is optional: with it the car is on the page /credits, without it not.
  garage: [
    {
      name: 'McLaren P1',
      file: 'assets/cars/p1.car',
      credit: {
        by: 'hartwelkisaka',
        model: 'https://skfb.ly/6TH6J',
        license: 'Creative Commons Attribution 4.0',
        licenseLink: 'http://creativecommons.org/licenses/by/4.0/',
        changes: 'simplified, interior removed, new materials.',
      },
    },
    { name: 'Audi R8', file: 'assets/cars/r8.car' },
    { name: 'Nissan GT-R R35', file: 'assets/cars/gtr.car' },
  ],
};
