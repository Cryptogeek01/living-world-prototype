// Data-driven world definition. Everything here is editable data (v2 "proposed defaults").
// North = -Z. Settlement fits inside a palisade of radius WALL_R.
export const WALL_R = 62;

// type drives the look; door = offset (local) where NPCs stand to use it.
export const BUILDINGS = [
  { id:'keep',     name:'The Keep',            type:'keep',    x:0,   z:-44, w:14, d:12, h:14 },
  { id:'elder',    name:"Elder Obi's Cottage", type:'house',   x:24,  z:-44, w:7,  d:6,  h:4 },
  { id:'scout',    name:'Scout Hut',           type:'house',   x:42,  z:-36, w:6,  d:5,  h:3.5 },
  { id:'lookoutW', name:'North-West Lookout',  type:'lookout', x:-42, z:-40, w:4,  d:4,  h:11 },
  { id:'family',   name:'Asta Household',      type:'house',   x:-26, z:-26, w:9,  d:7,  h:5 },
  { id:'hall',     name:'Great Hall',          type:'hall',    x:0,   z:-24, w:16, d:10, h:8 },
  { id:'storage',  name:'Storehouse',          type:'storage', x:27,  z:-24, w:10, d:8,  h:6 },
  { id:'forge',    name:"Borin's Forge",       type:'forge',   x:-28, z:-7,  w:9,  d:8,  h:5 },
  { id:'well',     name:'Well',                type:'well',    x:0,   z:-7,  w:3,  d:3,  h:2 },
  { id:'barracks', name:'Barracks',            type:'barracks',x:28,  z:-7,  w:14, d:7,  h:5.5 },
  { id:'workshop', name:"Builders' Workshop",  type:'house',   x:-28, z:9,   w:9,  d:7,  h:4.5 },
  { id:'market',   name:'Market',              type:'market',  x:0,   z:9,   w:14, d:10, h:3 },
  { id:'yard',     name:'Training Yard',       type:'yard',    x:29,  z:11,  w:16, d:12, h:0 },
  { id:'houses1',  name:'West Houses',         type:'house',   x:-30, z:25,  w:8,  d:6,  h:4 },
  { id:'kitchen',  name:'Communal Kitchen',    type:'house',   x:-12, z:27,  w:8,  d:6,  h:4.5 },
  { id:'range',    name:'Archery Range',       type:'range',   x:32,  z:29,  w:12, d:10, h:0 },
  { id:'farms',    name:'South-West Fields',   type:'farm',    x:-28, z:44,  w:22, d:14, h:0 },
  { id:'clinic',   name:'Clinic',              type:'house',   x:8,   z:37,  w:8,  d:6,  h:4.5 },
  { id:'guest',    name:'Guesthouse',          type:'house',   x:-8,  z:-40, w:8,  d:6,  h:4.5 },
  { id:'cottages', name:'Farm Cottages',       type:'house',   x:-44, z:30,  w:7,  d:6,  h:3.8 },
  { id:'lookoutE', name:'East Lookout',        type:'lookout', x:44,  z:40,  w:4,  d:4,  h:11 },
  { id:'gate',     name:'South Gate',          type:'gate',    x:0,   z:61,  w:12, d:4,  h:9 },
];

export const BUILD_TYPES = {
  hut:   { name:'Hut',        type:'house',   w:6, d:5, h:3.8, wood:15, stone:5,  hours:4 },
  tower: { name:'Watchtower', type:'lookout', w:4, d:4, h:11,  wood:25, stone:20, hours:8 },
};

// v2 roster. skin/hair/cloth are display colours only (identity data, persisted per id).
// job: work action label + where. soldier:true can train/patrol. builder:true takes build jobs.
export const ROSTER = [
  ['Darius Asta',27,'Garrison captain','#5a3a28','#1a1410','#3a3f46','barracks','yard','Drilling recruits',{soldier:1,captain:1,accent:'#8f272b'}],
  ['Amara Asta',41,'Council leader','#4a2e20','#120c0a','#2f3a6b','family','hall','Holding council',{f:1}],
  ['Kofi Asta',18,'Recruit','#6b4630','#141010','#6b5a44','family','yard','Practising forms',{soldier:1}],
  ['Safiya Asta',37,'Quartermaster','#5e3c2a','#16110e','#4a4034','storage','storage','Counting stores',{f:1}],
  ['Adaeze Okoro',29,'Farmer','#4e301f','#1b120c','#3e5a3a','cottages','farms','Tending crops',{f:1}],
  ['Tarin Bako',19,'Farmhand','#6e4a33','#17120e','#8a7350','cottages','farms','Hauling water to fields',{}],
  ['Nia Adeyemi',24,'Scholar','#4a2f22','#100c0a','#2f4a66','guest','hall','Copying archives',{f:1}],
  ['Chika Osei',31,'Healer','#5c3b29','#19120e','#cfc4a8','clinic','clinic','Treating patients',{f:1}],
  ['Zuri Mensah',28,'Merchant','#6a4530','#140f0c','#a7792f','kitchen','market','Trading at her stall',{f:1}],
  ['Bayo Okonkwo',27,'Carpenter','#4d3020','#0e0b09','#7b6a55','workshop','workshop','Shaping timber',{builder:1}],
  ['Eno Balogun',26,'Cook','#634130','#2a1a12','#8a3f2a','kitchen','kitchen','Baking bread',{f:1}],
  ['Malik Diallo',32,'Infantry guard','#3f281c','#0b0908','#4b4f55','barracks','gate','Watching the gate',{soldier:1}],
  ['Obi Nwosu',64,'Elder historian','#4a2f21','#8d8a84','#333236','elder','hall','Advising the council',{elder:1}],
  ['Imani Kalu',11,'Child','#8a5e40','#2a1d14','#4a6a90','houses1','hall','At lessons',{f:1,child:1}],
  ['Mira Eryndor',24,'Trader & envoy','#b5866a','#3a2618','#2f4d35','guest','market','Negotiating trade',{f:1}],
  ['Roran Veyr',31,'Ranger','#e0bfa6','#5a4632','#4a5662','scout','lookoutE','Scouting the treeline',{soldier:1}],
  ['Elske Veyr',34,'Diplomat','#ecd2bd','#b89a5e','#34507a','guest','hall','Exchanging letters',{f:1}],
  ['Eveline Solen',29,'Archer instructor','#e7c7ae','#9a4a22','#5a5a36','barracks','range','Instructing archers',{f:1,soldier:1}],
  ['Alden Solen',42,'Mason','#d7b49a','#8a8278','#8d8576','workshop','workshop','Dressing stone',{builder:1}],
  ['Borin Ironheart',76,'Dwarf blacksmith','#9a6a48','#c8c8c8','#4a3426','forge','forge','Hammering at the anvil',{dwarf:1}],
  // 8 levy recruits (named, persistent) so the yard drills like a real company
  ['Tunde Eze',20,'Levy recruit','#5a3a28','#141010','#6e3b2c','barracks','yard','Drilling',{soldier:1}],
  ['Kwame Asare',22,'Levy recruit','#4a2e20','#120c0a','#5b4a3a','barracks','yard','Drilling',{soldier:1}],
  ['Lars Hedin',23,'Levy recruit','#e0bfa6','#6a5038','#6b2f2a','barracks','yard','Drilling',{soldier:1}],
  ['Yusuf Bello',19,'Levy recruit','#6b4630','#141010','#4f4636','barracks','yard','Drilling',{soldier:1}],
  ['Femi Ojo',21,'Levy recruit','#4e301f','#1b120c','#733a2e','barracks','yard','Drilling',{soldier:1}],
  ['Aric Dunmore',24,'Levy recruit','#d7b49a','#4a3626','#5a4030','barracks','yard','Drilling',{soldier:1}],
  ['Sade Kalu',20,'Levy recruit','#5c3b29','#19120e','#66352c','barracks','yard','Drilling',{f:1,soldier:1}],
  ['Jabari Nnadi',22,'Levy recruit','#3f281c','#0b0908','#544638','barracks','yard','Drilling',{soldier:1}],
  // pass 5: a mixed town — washerwomen, a woman archer, children
  ['Kemi Adebayo',34,'Washerwoman','#5a3a28','#141010','#7a5a8a','cottages','well','Washing and fetching water',{f:1,wrap:'#c8892a'}],
  ['Ngozi Eze',46,'Water carrier','#4a2e20','#120c0a','#4a6a5a','houses1','well','Hauling water',{f:1,wrap:'#8f272b'}],
  ['Folake Ade',23,'Archer','#6b4630','#141010','#4a5a36','barracks','range','Loosing at the butts',{f:1,soldier:1,bow:1}],
  ['Ayo Okoro',8,'Child','#4e301f','#1b120c','#6a4a30','cottages','well','Playing chase',{child:1}],
  ['Lola Mensah',9,'Child','#6a4530','#140f0c','#a7792f','kitchen','well','Playing chase',{child:1,f:1,wrap:'#2f4a66'}],
  ['Tobi Bako',7,'Child','#6e4a33','#17120e','#5a6a3a','cottages','well','Running errands',{child:1}],
].map((r,i)=>({ id:i, name:r[0], age:r[1], role:r[2], skin:r[3], hair:r[4], cloth:r[5],
  home:r[6], work:r[7], workLabel:r[8], ...r[9] }));

// Training-yard formation slots (yard centre 29,11). h = facing (0 = +Z/south).
export const YARD_SLOTS = [
  { kind:'inst', x:29, z:6.0, h:0 },
  ...[12, 15.4].flatMap(z => [23.5, 29, 34.5].flatMap(cx => [
    { kind:'pairA', x:cx-1.15, z, h:Math.PI/2 }, { kind:'pairB', x:cx+1.15, z, h:-Math.PI/2 }])),
  ...[22.5, 25.75, 29, 32.25, 35.5].map(x => ({ kind:'drill', x, z:8.6, h:Math.PI })),
];

// Goblin ranks (data-driven). Only enabled ranks can spawn; higher ranks are defined but disabled for now.
// hp, dmg [min,max], speed m/s, scale vs human, atk = seconds per attack cycle, moves = attack repertoire (future use)
export const GOBLIN_RANKS = [
  { id:'scavenger', name:'Scavenger', tier:0, enabled:true,  hp:40,  dmg:[3,6],   speed:2.7, scale:0.62, atk:1.5, skin:'#55663a', gear:{ weapon:'knife', weaponScale:0.45, shield:false, helm:false }, moves:['slash','thrust'] },
  { id:'grunt',     name:'Grunt',     tier:0, enabled:true,  hp:60,  dmg:[5,9],   speed:2.4, scale:0.68, atk:1.7, skin:'#4d5e33', gear:{ weapon:'club',  weaponScale:0.7,  shield:false, helm:false }, moves:['overhead','slash','rising'] },
  { id:'raider',    name:'Raider',    tier:1, enabled:true,  hp:110, dmg:[9,14],  speed:2.5, scale:0.76, atk:1.8, skin:'#46552e', gear:{ weapon:'blade', weaponScale:0.85, shield:true,  helm:true  }, moves:['slash','thrust','bash'], leaderOnly:true, spawnChance:0.35 },
  { id:'warrior',   name:'Warrior',   tier:2, enabled:false, hp:180, dmg:[14,20], speed:2.4, scale:0.85, atk:1.9, skin:'#3e4c29', gear:{ weapon:'axe',   weaponScale:1.0,  shield:true,  helm:true  }, moves:['cleave','shield_wall','war_cry'] },
  { id:'chieftain', name:'Chieftain', tier:3, enabled:false, hp:350, dmg:[20,30], speed:2.3, scale:0.95, atk:2.0, skin:'#364323', gear:{ weapon:'greataxe', weaponScale:1.2, shield:false, helm:true }, moves:['cleave','rally','command','fear'] },
  { id:'warlord',   name:'Warlord',   tier:4, enabled:false, hp:700, dmg:[30,45], speed:2.2, scale:1.1,  atk:2.2, skin:'#2e3a1e', gear:{ weapon:'greatsword', weaponScale:1.4, shield:false, helm:true }, moves:['whirlwind','command','fear','summon_horde'] },
];
export const GOBLIN_NAMES = ['Snag','Grukk','Vizz','Narg','Skab','Murk','Ratch','Gobb','Zit','Krell','Nix','Brug'];

// Goblin camps in the wilds outside the palisade (positions are editable data)
export const CAMPS = [
  { id:'sw', name:'Mudfang camp',  x:-62, z:98,  goblins:['scavenger','grunt','scavenger','grunt'] },
  { id:'se', name:'Ashmaw camp',   x:82,  z:88,  goblins:['grunt','scavenger','grunt','scavenger'] },
  { id:'w',  name:'Rotbark camp',  x:-108,z:-18, goblins:['scavenger','scavenger','grunt'] },
];
