// A readable one-time password for a new admin: three unrelated words and two digits. They must change it at first sign-in.
const WORDS = ['coral', 'lantern', 'sunrise', 'mango', 'harbor', 'breeze', 'pebble', 'orchid', 'tidal', 'cinder', 'meadow', 'copper', 'velvet', 'anchor', 'maple', 'ember', 'lagoon', 'quartz', 'willow', 'saffron', 'thunder', 'bamboo', 'compass', 'dolphin', 'fiddle', 'garnet', 'hazel', 'indigo', 'jasmine', 'kettle', 'lotus', 'nectar', 'olive', 'plume', 'quill', 'raven', 'spruce', 'timber', 'umber', 'vapor']
const pick = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n
export const passphrase = () => `${WORDS[pick(WORDS.length)]}-${WORDS[pick(WORDS.length)]}-${WORDS[pick(WORDS.length)]}-${String(10 + pick(90))}`
