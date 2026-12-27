const {writeFileSync} = require('node:fs');
const {join} = require('node:path');
const {Dex} = require('../pokemon-showdown/dist/sim/dex');

const dex = Dex.mod('gen9');
const stats = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const regionalForm = /^(Alola|Galar|Hisui|Paldea)(?:-|$)/;

function isOfficial(species) {
    return species.num > 0 && species.isNonstandard !== 'Custom' && species.isNonstandard !== 'CAP';
}

function canEvolve(species) {
    // Meltan evolves into Melmetal in Pokémon GO, outside Showdown's evolution data.
    return species.id === 'meltan' ||
        species.evos.some(name => isOfficial(dex.species.get(name)));
}

function isFullyEvolved(species) {
    if (canEvolve(species)) return false;
    // Eternal Flower Floette has no further evolution. Its Mega form shares that line.
    if (species.id === 'floetteeternal' || species.id === 'floettemega') return true;
    // Regional forms have their own evolution lines. Other variants can omit
    // their base species' evolution data, as with Pikachu's cap forms.
    // Pikachu-Alola is a cap form and shares Pikachu's evolution line.
    const hasRegionalLine = regionalForm.test(species.forme) && species.id !== 'pikachualola';
    return hasRegionalLine || !canEvolve(dex.species.get(species.baseSpecies));
}

function statCreeps(candidate, target) {
    const candidateStats = candidate.baseStats;
    const targetStats = target.baseStats;
    return stats.every(stat => candidateStats[stat] >= targetStats[stat]) &&
        stats.some(stat => candidateStats[stat] > targetStats[stat]);
}

function compareNames(a, b) {
    return a.name.localeCompare(b.name, 'en');
}

function hasDistinctFormStats(species) {
    if (!species.forme) return true;
    const baseline = dex.species.get(species.changesFrom || species.baseSpecies);
    return stats.some(stat => species.baseStats[stat] !== baseline.baseStats[stat]);
}

function longestStatCreepChain(ranking) {
    const paths = new Map();
    let longest = null;

    // The ranking is sorted by ascending creeper count. Each creeper has
    // strictly fewer creepers than its target, by transitivity.
    for (const {name, creepers} of ranking) {
        let next = null;
        for (const creeper of creepers) {
            // Only ranked Pokémon can be part of the chain.
            const path = paths.get(creeper.name);
            if (path && (!next || path.length > next.length)) next = path;
        }
        const path = {name, next, length: 1 + (next?.length ?? 0)};
        paths.set(name, path);
        if (!longest || path.length > longest.length) longest = path;
    }

    const chain = [];
    for (let path = longest; path; path = path.next) chain.push(path.name);
    return chain;
}

const officialSpecies = dex.species.all()
    .filter(species => species.id !== 'eternatuseternamax' && isOfficial(species) && hasDistinctFormStats(species))
    .sort(compareNames);
const ranking = officialSpecies
    .filter(isFullyEvolved)
    .map(target => ({
        name: target.name,
        creepers: officialSpecies.filter(candidate => statCreeps(candidate, target)),
    }))
    .sort((a, b) => a.creepers.length - b.creepers.length || compareNames(a, b));

const noCreepers = ranking.filter(({creepers}) => creepers.length === 0).map(({name}) => name);
const longestChain = longestStatCreepChain(ranking);
const lines = [
    'Excluded Pokémon: Eternatus-Eternamax',
    '',
    `Pokémon for which nothing stat creeps: ${noCreepers.join(', ')}`,
    '',
    `Longest stat-creep chain (${longestChain.length} Pokémon): ${longestChain.join(' → ')}`,
    '',
    'Pokémon that are stat-crept',
    ...ranking.filter(({creepers}) => creepers.length > 0).map(({name, creepers}) =>
        `${name} ( ${creepers.length}): ${creepers.map(species => species.name).join(', ')}`),
];
const outputPath = join(__dirname, 'statcreep-bst.txt');
writeFileSync(outputPath, lines.join('\n') + '\n', 'utf8');
console.log(`Wrote ${ranking.length} entries to ${outputPath}`);
