/* Tests for the ingredients-vs-tags check. Run: node allergen-check.test.mjs
 * Every case is a real dish from the 2026-10-17..21 payloads, judged by hand
 * (projects/allergen-xcheck/NOTES.md). Ingredient strings are trimmed to the part that matters. */
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const A = require(path.join(HERE, 'allergen-check.js'));

let pass = 0, fail = 0;
const check = (n, c, d = '') => c ? (pass++, console.log(`  ok   ${n}`))
                                  : (fail++, console.log(`  FAIL ${n}${d ? '  — ' + d : ''}`));
const flags = (i, a = '', x = '') => A.untagged({ i, a, x }).map(h => h.allergen).sort().join(',');

console.log('\n1. real misses are flagged, with the phrase');
check('soy sauce, untagged -> SOY and WHEAT', flags('jackfruit, soy sauce, lime') === 'SOY,WHEAT');
check('mayonnaise, tagged MILK SOY -> EGG', flags('corn, mayonnaise, cotija', 'MILK, SOY') === 'EGG');
check('coconut liquid aminos -> COCONUT', flags('portobello, coconut liquid aminos') === 'COCONUT');
check('coconut milk, untagged -> COCONUT (milk alternative must not hide coconut)',
      flags('beef, red curry paste, coconut milk, lime juice') === 'COCONUT');
check('cashews in ingredients, TREENUTS only as shared equipment -> TREENUTS',
      flags('shrimp, cream, cashews', 'MILK, SHELLFISH', 'TREENUTS') === 'TREENUTS');
check('smoky aioli -> EGG; hot dog bun -> WHEAT',
      flags('sausage, hot dog bun, smoky aioli sauce') === 'EGG,WHEAT');
const h = A.untagged({ i: 'jackfruit, soy sauce', a: '' }).find(x => x.allergen === 'WHEAT');
check('the matched phrase is returned for quoting', h && h.phrase === 'soy sauce', JSON.stringify(h));
// The page prints `mentions "<phrase>"`. PEANUTS and COCONUT match without a capture group,
// so the phrase has to be the whole match, or the card reads `mentions "undefined"`.
const ph = A.untagged({ i: 'chicken, peanuts, coconut milk', a: '' }).map(x => `${x.allergen}:${x.phrase}`).join();
check('every rule quotes a real phrase, including the group-less ones', ph === 'PEANUTS:peanuts,COCONUT:coconut', ph);

console.log('\n2. tagged allergens are not re-reported');
check('tofu tagged SOY', flags('tofu, ginger', 'SOY') === '');
check('mayonnaise tagged EGG', flags('ramen noodles, mayonnaise', 'EGG, SESAME, SOY, WHEAT') === '');

console.log('\n3. known false positives stay quiet');
check('"soy-free sauce"', flags('pork, lemongrass marinade (soy-free sauce [canola oil])') === '');
check('egg substitute', flags('tofu, egg substitute, onion', 'SOY') === '');
check('"egg" / "milk" substitute in quotes',
      flags('tofu, "egg" substitute, "milk" substitute, flour', 'SOY, TREENUTS, WHEAT') === '');
check('vegetarian oyster sauce', flags('eggplant, tofu, vegetarian oyster sauce, tamari', 'SOY, WHEAT') === '');
check('king oyster mushroom', flags('jackfruit, shredded king oyster mushroom') === '');
check('mustard flour / soy flour / rice flour / corn starch flour',
      flags('mustard flour, white rice flour, soy flour, corn starch flour', 'SOY') === '');
check('GF hamburger bun', flags('jackfruit, GF hamburger bun') === '');
check('Daiya sliced cheddar cheese + non allergen plant based butter',
      flags("gluten-free bread, Daiya sliced cheddar cheese, non allergen plant based butter", 'COCONUT') === '');
check('Prime Roots "tofu" is koji, not soy', flags('prime roots tofu (mycoprotein, koji), ginger', 'COCONUT') === '');
check('eggplant, butternut, peanut butter is not MILK',
      flags('eggplant, butternut squash, peanut butter', 'PEANUTS') === '');
check('"free from the top food allergens" opts the whole item out',
      flags('sliced bread, alternative milk) Free from the top food allergens.') === '');
check('soybean oil is a refined oil, not SOY', flags('vinegar, vegetable oil [soybean oil, canola oil]') === '');

console.log('\n4. no data at all, and the warning for an active exclusion');
const bar = { n: 'Nacho Bar', i: '', a: '', x: '' };
check('Nacho Bar has no data', A.noData(bar));
check('a dish with tags is not no-data', !A.noData({ i: '', a: 'MILK', x: '' }));
check('no exclusion -> no warning', !A.warnFor(bar, new Set()).noData);
check('exclusion -> no-data warning', A.warnFor(bar, new Set(['MILK'])).noData);
const carn = { i: 'jackfruit, soy sauce', a: '', x: '' };
check('warning only for excluded allergens',
      A.warnFor(carn, new Set(['SOY'])).hits.map(x => x.allergen).join() === 'SOY');
check('excluding something unrelated -> no hits', A.warnFor(carn, new Set(['FISH'])).hits.length === 0);

console.log('\n5. diet tags contradicted by the dish\'s own allergen tags (projects/diet-tag-check)');
const why = (d) => A.dietConflicts(d).map(c => `${c.tag}:${c.why}`).sort().join(',');
check('Picadillo Burrito: tagged vegan, allergen EGG -> vg:egg',
      why({ n: 'Plant-Forward Picadillo Burrito', i: 'plant-forward "beef" crumbles (pea protein, contains egg), flour tortilla',
            a: 'EGG, WHEAT', x: 'SOY', t: ['vg'] }) === 'vg:egg');
check('Korean tempeh: vegan with honey in the glaze -> vg:honey',
      why({ i: 'tempeh, glaze (gochujang, tamari, sugar, sesame oil, honey, water)', a: 'SESAME, SOY, WHEAT', t: ['vg'] }) === 'vg:honey');
check('vegetarian with EGG and MILK is fine', why({ i: 'meatless cutlet', a: 'EGG, MILK, WHEAT', t: ['v'] }) === '');
check('vegan with oat milk / plant-forward "beef" (no allergen tag) is fine',
      why({ i: 'potatoes, oat milk, vegan butter, plant-forward "beef" crumbles', a: '', t: ['gf', 'vg'] }) === '');
check('vegetarian with SHELLFISH -> v:shellfish', why({ i: 'noodles', a: 'SHELLFISH, WHEAT', t: ['v'] }) === 'v:shellfish');
check('gluten-free with WHEAT -> gf:wheat', why({ i: 'pasta', a: 'WHEAT', t: ['gf'] }) === 'gf:wheat');
check('honeydew, honeycrisp, vegan honey, agar are not honey/gelatin',
      why({ i: 'honeydew melon, honeycrisp apple, vegan honey, agar', a: '', t: ['vg', 'v'] }) === '');
check('shared-equipment field (x) is not a contradiction', why({ i: 'rice', a: '', x: 'EGG, MILK', t: ['vg'] }) === '');
check('untagged dish -> nothing', why({ i: 'honey, eggs', a: 'EGG', t: [] }) === '');
check('gelatin contradicts vegetarian too', why({ i: 'gelatin, sugar', a: '', t: ['v'] }) === 'v:gelatin');

console.log('\n5b. an animal named in a vegan/vegetarian dish (R&DE clsV_Row on Chicken Tinga, 2026-11-22)');
check('Chicken Tinga Tostada, tagged vegetarian -> v:chicken',
      why({ n: 'Chicken Tinga Tostada', i: '[ HALAL ] chicken tinga (chicken, tinga sauce (onions, pasilla chili, tomatoes))', a: '', t: ['h', 'v'] }) === 'v:chicken');
check('Breakfast Taco Bar, pork chorizo under a vegetarian tag -> v:pork',
      why({ n: 'Breakfast Taco Bar', i: 'corn tortilla, green avocado salsa, pork chorizo, black beans', a: '', t: ['v'] }) === 'v:pork');
check('chicken base in a vegan sauce -> vg:chicken',
      why({ n: 'Creamy Tofu Tarragon', i: 'white wine, coconut heavy cream, chicken base, tarragon', a: '', t: ['gf', 'vg'] }) === 'vg:chicken');
check('plain oyster sauce -> v:oyster sauce', why({ n: 'Garlic Noodle', i: 'garlic, parmesan cheese, tamari, oyster sauce', a: 'MILK, SOY', t: ['v'] }) === 'v:oyster sauce');
check('animal in the name only -> flagged, from the name',
      A.dietConflicts({ n: 'Chicken Tinga Tostada', i: '', t: ['v'] }).map(c => c.from).join() === 'name');
check('tagged vegan AND vegetarian -> one mark, the stricter', why({ n: 'Tostada', i: 'chicken, salsa', t: ['vg', 'v'] }) === 'vg:chicken');
check('a stand-in prefix does not reach across "and"', why({ n: 'Stir Fry', i: 'tofu and chicken, rice', t: ['v'] }) === 'v:chicken');
check('a meat word on an untagged dish is no conflict', why({ n: 'Chicken Tinga Tostada', i: 'chicken', t: ['gf'] }) === '');
// Negative controls: every one is real 10-17..11-22 ingredient text that reads as meat to a bare word match.
const stand = [
  ['Plant-Forward "Beef" Ropa Vieja', 'plant-forward gardein beef ( soy , wheat ), veggie soup base'],
  ['Beyond Keema Aloo (Branner)', 'tomatoes, potatoes, beyond ground "beef", garam masala'],
  ['Plant-Forward Schnitzel', 'meatless breaded "chicken" cutlet, paprika, garlic'],
  ['Charred Blackened Tofu Steak', 'tofu ( soy ), oat milk, chicken flavor seasoning (garlic, onion)'],
  ['Ratsherrenpfanne', 'butter, olive/canola oil blend, beef-style vegetable soup base'],
  ['RSK Dirty Rice', 'crumbles (pea protein isolate, canola oil, beef type flavor [yeast extract])'],
  ['Oyster Mushroom Piccata', 'oyster mushroom, chicken seasoning, garbanzo flour'],
  ['Nuoc Cham', 'vegan fish sauce ( soy , wheat ), rice vinegar'],
  ['Vegetable Stir-Fry', 'cabbage, carrots, garlic, vegetarian oyster sauce, canola/olive oil'],
  ['Beyond Italian Sausage & Peppers', 'peppers, red pepper flakes, plant forward Italian sausage'],
  ['Wild Rice & Beyond Sausage Stuffed Peppers', 'beyond sausage, wild rice, oil, onion'],
  ['Meatless Sausage Patty', 'coconut oil, pea protein, canola oil, natural flavors'],
  ['Vegan "Meatballs" in Red Sauce', 'marinara sauce ( soy ), meatless "meatballs" (pea protein)'],
  ['Jackfruit Carnitas', 'jackfruit, cumin, orange'],
  ['Tempeh Salisbury Steak', 'tempeh, mushroom gravy'],
];
for (const [n, i] of stand) check(`${n} is a stand-in  [negative control]`, why({ n, i, a: '', t: ['vg'] }) === '', why({ n, i, a: '', t: ['vg'] }));

console.log('\n6. pork, and R&DE\'s "non-halal" note (projects/pork-marker)');
const pk = (d) => { const r = A.porkNote(d); return r ? `${r.kind}:${r.phrase}` : null; };
check('pork named in ingredients', pk({ n: 'Carolina Pulled Pork', i: 'pork, apple cider vinegar', t: ['gf'] }) === 'pork:pork');
check('pork named only in the dish name', pk({ n: 'Ham Scramble', i: '', t: [] }) === 'pork:ham');
check('R&DE annotation on pork still reads as pork', pk({ n: 'Carnitas', i: '(non-halal) pork, onions', t: [] }) === 'pork:carnitas');
check('a vegan tag alone rules out pork words  [negative control]', pk({ n: 'Hongos Carnitas', i: 'mushrooms, achiote', t: ['vg'] }) === null);
check('lard in refried beans', pk({ n: 'Crispy Corn Tostada', i: '(non-halal) lard (in refried beans), corn', t: [] }) === 'pork:lard');
check('not halal without pork: chicken sausage, sheep casing',
  pk({ n: 'Chicken Apple Sausage', i: 'chicken, apples, (non-halal) sheep casing', t: [] }) === 'not-halal:non-halal');
check('"not halal" spelled out', pk({ n: 'Scramble', i: 'eggs, chicken apple sausage (not halal)', t: [] }) === 'not-halal:not halal');
check('a vegetarian dish keeps R&DE\'s note (wine)', pk({ n: 'Lemon Beurre Blanc', i: '(non-halal) dry white wine, butter', t: ['gf', 'v'] }) === 'not-halal:non-halal');
check('pork under a vegetarian tag is still pork (Breakfast Taco Bar)',
  pk({ n: 'Breakfast Taco Bar', i: 'corn tortilla, green avocado salsa, pork chorizo, black beans', t: ['v'] }) === 'pork:pork');
check('vegan "carnitas" is not pork  [negative control]', pk({ n: 'Jackfruit Carnitas', i: 'jackfruit, cumin', t: ['vg'] }) === null);
check('turkey bacon is not pork  [negative control]', pk({ n: 'Turkey Bacon', i: 'turkey thigh meat, sea salt', t: ['gf'] }) === null);
check('hamburger is not ham  [negative control]', pk({ n: 'Hamburger', i: 'beef patty, bun', t: [] }) === null);
check('graham crackers are not ham  [negative control]', pk({ n: 'Pie', i: 'graham cracker crust', t: [] }) === null);
check('gelatin claims nothing (no animal named)  [negative control]', pk({ n: 'Minestrone', i: 'pasta, gelatin, beef stock', t: [] }) === null);
check('plain "sausage" claims nothing  [negative control]', pk({ n: 'Sausage & Mushroom Pizza', i: 'pizza dough, sausage', t: [] }) === null);
check('R&DE\'s "(HALAL)" note is not "non-halal"  [negative control]', pk({ n: 'Steak', i: 'beef (HALAL), mushroom', t: [] }) === null);
check('empty dish', pk({}) === null);

console.log('\n7. alcohol R&DE didn\'t note (projects/alcohol-marker); real 10-17..11-08 ingredient text');
check('white wine in a vegan sauce', pk({ n: 'Creamy Tofu Tarragon', i: 'shallots, garlic, white wine, coconut heavy cream', t: ['gf', 'vg'] }) === 'alcohol:wine');
check('lager beer in beans', pk({ n: 'Borracho Pinto Beans', i: 'pinto beans, water, lager style beer, red onion', t: [] }) === 'alcohol:lager');
check('ale in a batter', pk({ n: 'Crispy Shrimp Tacos', i: 'soybean oil, yellow corn flour, ale, corn starch', t: [] }) === 'alcohol:ale');
check('plain mirin', pk({ n: 'Tteokbokki', i: 'canola oil, gochugaru, gochujang, mirin, sugar', t: ['vg'] }) === 'alcohol:mirin');
check('plain "alcohol" in a sauce', pk({ n: 'Kung Pao Vegetables', i: 'salted chili, soybeans, salt, alcohol, garlic', t: ['vg'] }) === 'alcohol:alcohol');
check('R&DE\'s note outranks alcohol', pk({ n: 'Lemon Beurre Blanc', i: '(non-halal) dry white wine', t: ['v'] }) === 'not-halal:non-halal');
check('pork outranks alcohol', pk({ n: 'Cantonese Char Siu Pork', i: 'pork, Shaoxing rice wine (alcohol)', t: [] }) === 'pork:pork');
check('every wine vinegar is vinegar  [negative control]', pk({ n: 'Caponata', i: 'red wine vinegar, sherry wine vinegar, rice wine vinegar, white wine vinegar, champagne vinegar', t: ['vg'] }) === null);
check('sherry vinegar alone  [negative control]', pk({ n: 'Bravas', i: 'paprika, sherry vinegar, olive oil', t: ['vg'] }) === null);
check('alcohol-free mirin, alcohol free tamari  [negative control]', pk({ n: 'Teriyaki', i: 'alcohol-free mirin, alcohol free tamari, sugar', t: ['gf'] }) === null);
check('wine flavor, sugar alcohol, ginger ale  [negative control]', pk({ n: 'Gravy', i: 'beet, artificial wine flavor, erythritol (sugar alcohol), ginger ale', t: [] }) === null);
check('apple cider syrup is not hard cider  [negative control]', pk({ n: 'Chicken & Waffles', i: 'Apple Cider Syrup (apple cider, sugar)', t: [] }) === null);
check('"sake" in a dish name claims nothing  [negative control]', pk({ n: 'Sake Teriyaki Bowl', i: 'salmon, rice, teriyaki sauce', t: [] }) === null);

console.log('\n9. regex edges no real dish exercised (bin/regexwit witnesses, 2026-12-14)');
// Singulars: every `s?` in a positive pattern is there because the menu writes both forms.
for (const [i, want] of [['fried egg', 'EGG'], ['tortilla', 'WHEAT'], ['pretzel', 'WHEAT'], ['soybean', 'SOY'],
  ['peanut', 'PEANUTS'], ['sardine', 'FISH'], ['scallop', 'SHELLFISH'], ['clam', 'SHELLFISH'], ['mussel', 'SHELLFISH'],
  ['oyster', 'SHELLFISH'], ['almond', 'TREENUTS'], ['walnut', 'TREENUTS'], ['pecan', 'TREENUTS'], ['cashew', 'TREENUTS'],
  ['pistachio', 'TREENUTS'], ['hazelnut', 'TREENUTS']])
  check(`singular "${i}" -> ${want}`, flags(i) === want, flags(i));
// A stand-in named twice is a stand-in both times: every strip pattern is global.
for (const [i, want] of [['dairy-free cheese, dairy-free cheese', ''], ['non-dairy cheese, non-dairy cheese', ''],
  ['vegan butter, vegan butter', ''], ['egg substitute, egg substitute', ''], ['prime roots tofu, prime roots tofu', ''],
  ['just egg, just egg', ''], ['aquafaba mayo, aquafaba mayo', ''], ['daiya cheese, daiya cheese', ''],
  ['gf bread, gf bread', ''], ['imitation crab, imitation crab', ''], ['oat milk, oat milk', ''],
  ['nut butter, nut butter', ''], ['butter lettuce, butter lettuce', ''], ['cream of tartar, cream of tartar', ''],
  ['cream soda, cream soda', ''], ['corn tortilla, corn tortilla', ''], ['soybean oil, soybean oil', ''],
  ['oyster mushroom, oyster mushrooms', ''], ['almond milk, almond milk', ''], ['peanut butter, peanut butter', 'PEANUTS']])
  check(`twice: "${i}" -> ${want || 'nothing'}`, flags(i) === want, flags(i));
// One-word spellings and optional parts.
for (const [i, want] of [['nondairy cheese', ''], ['vegan butter', ''], ['corn tortilla', ''],
  ['free from the top allergens; milk', ''], ['free from the top food allergens; milk', '']])
  check(`"${i}" -> ${want || 'nothing'}`, flags(i) === want, flags(i));
check('vegan honey is not honey', why({ n: 'Toast', i: 'vegan honey, bread', t: ['vg'] }) === '', why({ n: 'Toast', i: 'vegan honey, bread', t: ['vg'] }));
check('honeyfree is not honey', why({ n: 'Toast', i: 'honeyfree syrup', t: ['vg'] }) === '');
check('vegan honey twice is still not honey', why({ n: 'Toast', i: 'vegan honey, vegan honey', t: ['vg'] }) === '');
check('chicharrón is pork', pk({ n: 'Tacos', i: 'chicharrón, salsa', t: [] }) === 'pork:chicharrón');
check('soy ham is not pork', pk({ n: 'Wrap', i: 'soy ham, soy ham', t: [] }) === null);
check('"nonhalal" in one word is R&DE\'s note', pk({ n: 'Stew', i: 'beef (nonhalal)', t: [] }) === 'not-halal:nonhalal');
check('whisky is alcohol', pk({ n: 'Cake', i: 'whisky glaze', t: [] }) === 'alcohol:whisky');
for (const i of ['alcohol-free wine', 'alcoholfree wine', 'non-alcoholic beer', 'nonalcoholic beer', 'sugar alcohol, sugar alcohol',
  'ginger ale, ginger ale', 'rum flavor', 'rum flavoring', 'artificial rum flavour', 'rum flavor, rum flavor'])
  check(`"${i}" is not alcohol`, pk({ n: 'X', i, t: [] }) === null, pk({ n: 'X', i, t: [] }));

check('twice: "alternative milk" -> nothing', flags('alternative milk, alternative milk') === '', flags('alternative milk, alternative milk'));
check('honey-free twice is still not honey', why({ n: 'Toast', i: 'honey-free syrup, honey-free glaze', t: ['vg'] }) === '');
check('two quoted stand-ins are both stand-ins', why({ n: 'Bowl', i: 'jackfruit "carnitas", plant-forward "chicken"', t: ['v'] }) === '',
  why({ n: 'Bowl', i: 'jackfruit "carnitas", plant-forward "chicken"', t: ['v'] }));

// NOT_HALAL's brackets are optional on BOTH sides: R&DE writes the note bare too.
check('a bare "nonhalal" is R&DE\'s note', pk({ n: 'Stew', i: 'beef, nonhalal', t: [] }) === 'not-halal:nonhalal', pk({ n: 'Stew', i: 'beef, nonhalal', t: [] }));
check('"non-halal)" missing its open bracket is the note', pk({ n: 'Stew', i: 'beef non-halal)', t: [] }) === 'not-halal:non-halal');
check('"(non-halal" missing its close bracket is the note', pk({ n: 'Stew', i: 'beef (non-halal', t: [] }) === 'not-halal:non-halal');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
