const {writeFileSync} = require('node:fs');
const {join} = require('node:path');
const {Dex} = require('../pokemon-showdown/dist/sim/dex');

const dex = Dex.mod('gen9');
const maximumAdjustedBst = 800; //Sometimes tone it down to 420
const regionalForm = /^(Alola|Galar|Hisui|Paldea)(?:-|$)/;

function isOfficial(species) {
    return species.num > 0 && species.isNonstandard !== 'Custom';
}

function canEvolve(species) {
    // Meltan evolves into Melmetal in Pokémon GO, outside Showdown's evolution data.
    return species.id === 'meltan' ||
        species.evos.some(name => isOfficial(dex.species.get(name)));
}

function isFullyEvolved(species) {
    if (canEvolve(species)) return false;
    // Regional forms have their own evolution lines. Other variants can omit
    // their base species' evolution data, as with Pikachu's cap forms.
    // Pikachu-Alola is a cap form and shares Pikachu's evolution line.
    const hasRegionalLine = regionalForm.test(species.forme) && species.id !== 'pikachualola';
    return hasRegionalLine || !canEvolve(dex.species.get(species.baseSpecies));
}

function adjustedBst(species) {
    const {hp, atk, def, spa, spd, spe} = species.baseStats;
    return hp + def + spd + spe + Math.max(atk, spa);
}

const ranking = dex.species.all()
    .filter(species => isOfficial(species) && isFullyEvolved(species))
    .map(species => ({name: species.name, total: adjustedBst(species)}))
    .filter(entry => entry.total <= maximumAdjustedBst)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'en'));

const lines = [
    'Adjusted Base Stat Total | Pokémon',
    ...ranking.map(({name, total}) => `${total} | ${name}`),
];
const outputPath = join(__dirname, 'adjusted-bst.txt');
writeFileSync(outputPath, lines.join('\n') + '\n', 'utf8');
console.log(`Wrote ${ranking.length} entries to ${outputPath}`);
