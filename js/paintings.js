// The collection. Images are saved in paintings/, from claudemonetgallery.org.
// Set LOCAL_IMAGES to false to load them from the gallery site instead.
const LOCAL_IMAGES = true;
const GALLERY = 'https://www.claudemonetgallery.org';

function imageURL(p, width) {
  return LOCAL_IMAGES ? `paintings/${p.id}.jpg`
    : `${GALLERY}/api/img/claude-oscar-monet/${p.src}.jpg?w=${width}&q=85&v=3`;
}

const LEVELS = [
  { n: 1, pieces: 12, room: 1 }, { n: 2, pieces: 24, room: 1 },
  { n: 3, pieces: 48, room: 2 }, { n: 4, pieces: 70, room: 2 },
  { n: 5, pieces: 108, room: 3 }, { n: 6, pieces: 150, room: 3 },
];
const NEEDED = 2; // paintings to finish in a level before the next one opens

// w/h are the source pixel sizes; only the ratio matters.
const PAINTINGS = [
  { id: 'impression-sunrise', level: 1, title: 'Impression, Sunrise', year: '1872', w: 1400, h: 1117, src: 'paintingsL/80912/impression-sunrise-reproductio',
    note: 'The harbour at Le Havre in early mist. A critic’s jab at the title gave Impressionism its name.' },
  { id: 'woman-with-a-parasol', level: 1, title: 'Woman with a Parasol', year: '1875', w: 1129, h: 1400, src: 'paintingsL/81443/the-walk-woman-with-a-parasol-',
    note: 'Camille Monet and their son Jean on a windy hillside, seen from below against the sky.' },
  { id: 'poppies-argenteuil', level: 1, title: 'Poppies at Argenteuil', year: '1873', w: 1062, h: 796, src: 'b/a/base_8104834',
    note: 'Two pairs of figures wade through a slope of poppies, each flower a single dab of red.' },
  { id: 'sailing-sainte-adresse', level: 1, title: 'Sailing at Sainte-Adresse', year: '', w: 1000, h: 632, src: 'b/a/base_11937782',
    note: 'One brown sail on the Channel, below the headland near Monet’s childhood home of Le Havre.' },

  { id: 'fishing-boats-pourville', level: 2, title: 'Fishing Boats off Pourville', year: '1882', w: 1246, h: 1024, src: 'paintingsL/80825/fishing-boats-off-pourville-re',
    note: 'Violet sails on a pale green sea, from Monet’s working season on the Normandy coast.' },
  { id: 'the-magpie', level: 2, title: 'The Magpie', year: '1868–69', w: 1400, h: 951, src: 'paintingsL/81302/the-magpie-reproduction-monet',
    note: 'Snow painted in blue, violet and cream. The bird sits on the gate like a note on a stave.' },
  { id: 'terrace-sainte-adresse', level: 2, title: 'Terrace at Sainte-Adresse', year: '1867', w: 1400, h: 1031, src: 'paintingsL/98601/terrace-at-the-seaside-sainte-',
    note: 'Monet’s family beside the sea, with flags, flowers and shipping stacked in flat bands.' },
  { id: 'red-boats', level: 2, title: 'Red Boats, Argenteuil', year: '1875', w: 1024, h: 794, src: 'b/o/boat',
    note: 'The Seine at Argenteuil, where Monet lived for most of the 1870s.' },

  { id: 'mount-kolsaas', level: 3, title: 'Mount Kolsaas, Norway', year: '1895', w: 1280, h: 835, src: 'paintingsL/80991/mount-kolsaas-norway-reproduct',
    note: 'Painted on a winter trip to Norway. Monet returned to this mountain again and again.' },
  { id: 'haystack-sunset', level: 3, title: 'Haystack at Sunset', year: '1891', w: 750, h: 583, src: 'b/a/base_9864387',
    note: 'One of the grainstacks near Monet’s house, painted in every season and hour of light.' },
  { id: 'boats-etretat', level: 3, title: 'Boats on the Beach at Étretat', year: '1883', w: 1280, h: 1023, src: 'paintingsL/80711/boats-on-the-beach-at-etretat-',
    note: 'The fishing fleet hauled up on the shingle beneath the chalk cliffs.' },
  { id: 'tulips-holland', level: 3, title: 'Field of Tulips in Holland', year: '1886', w: 1400, h: 1091, src: 'paintingsL/80815/field-of-tulips-in-holland-rep',
    note: 'Strips of flowers run to the windmill, from a short spring visit to the Netherlands.' },

  { id: 'fishermans-house', level: 4, title: 'The Fisherman’s House at Varengeville', year: '1882', w: 1400, h: 1151, src: 'paintingsL/81245/the-fishermans-house-at-vareng',
    note: 'A small roof on the clifftop, with nothing but gorse between it and the sea.' },
  { id: 'normandy-train', level: 4, title: 'Arrival of the Normandy Train', year: '1877', w: 1400, h: 1034, src: 'paintingsL/80681/arrival-of-the-normandy-train-',
    note: 'Steam under the glass roof of the Gare Saint-Lazare in Paris.' },
  { id: 'garden-vetheuil', level: 4, title: 'The Artist’s Garden at Vétheuil', year: '1880', w: 1092, h: 1400, src: 'paintingsL/98900/the-artist-s-garden-at-vetheui',
    note: 'Sunflowers crowd the steps down from Monet’s rented house by the Seine.' },
  { id: 'san-giorgio', level: 4, title: 'San Giorgio Maggiore at Dusk', year: '1908', w: 1400, h: 992, src: 'paintingsL/81119/san-giorgio-maggiore-at-dusk-r',
    note: 'The island church across the water, from Monet’s only visit to Venice.' },

  { id: 'seine-vetheuil', level: 5, title: 'Bank of the Seine, Vétheuil', year: '1880', w: 1400, h: 959, src: 'paintingsL/216770/bank-of-the-seine-vetheuil-rep',
    note: 'Wildflowers fill the near bank. The far shore is little more than a row of poplars.' },
  { id: 'japanese-bridge', level: 5, title: 'The Water Lily Pond', year: '1899', w: 1052, h: 1400, src: 'b/a/base_8145565',
    note: 'The footbridge Monet had built over the pond in his garden at Giverny.' },
  { id: 'houses-of-parliament', level: 5, title: 'Houses of Parliament, Westminster', year: 'c. 1903', w: 1028, h: 907, src: 'b/a/base_14626451',
    note: 'Begun from a window across the Thames. Monet said he loved London for its fog.' },
  { id: 'rue-montorgueil', level: 5, title: 'Rue Montorgueil Decked with Flags', year: '1878', w: 650, h: 919, src: 'b/a/base_9861785',
    note: 'A national celebration in Paris, painted from a balcony above the crowd.' },

  { id: 'water-lilies', level: 6, title: 'Water-Lilies III', year: '1903', w: 1040, h: 838, src: 'b/a/base_14629453',
    note: 'No horizon and no bank: only the surface of the pond and what it reflects.' },
  { id: 'boulevard-capucines', level: 6, title: 'Boulevard des Capucines', year: '1873–74', w: 1039, h: 1400, src: 'paintingsL/80717/boulevard-des-capucines-reprod',
    note: 'The view from the photographer Nadar’s studio, where the first Impressionist show was held.' },
  { id: 'iris-garden', level: 6, title: 'The Iris Garden at Giverny', year: '1900', w: 1400, h: 1345, src: 'paintingsL/81282/the-iris-garden-at-giverny-rep',
    note: 'Beds of iris under the trees, planted by Monet with his palette in mind.' },
  { id: 'waterloo-bridge', level: 6, title: 'Waterloo Bridge, Dawn', year: '', w: 1035, h: 656, src: 'b/a/base_14623849',
    note: 'One of dozens of views of this bridge. Here the fog has turned the whole river green.' },
];

const byId = id => PAINTINGS.find(p => p.id === id);
const levelOf = p => LEVELS[p.level - 1];
const inLevel = n => PAINTINGS.filter(p => p.level === n);

// Exact piece count, with the squarest pieces this painting's shape allows.
function gridFor(p) {
  const n = levelOf(p).pieces, a = p.w / p.h;
  let best = null;
  for (let c = 1; c <= n; c++) {
    if (n % c) continue;
    const r = n / c, score = Math.abs(Math.log(a * r / c));
    if (!best || score < best.score) best = { cols: c, rows: r, score };
  }
  return best;
}
