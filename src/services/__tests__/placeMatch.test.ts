import test from 'node:test';
import assert from 'node:assert/strict';
import { hasGoodMatch } from '../placeMatch';

const place = (main_text: string, secondary_text = '') => ({ structured_formatting: { main_text, secondary_text } });

test('acierta si el nombre contiene lo escrito, sin importar tildes ni palabras a medias', () => {
  assert.equal(hasGoodMatch('federal ma', [place('Federal Mall', 'David, Chiriquí')]), true);
  assert.equal(hasGoodMatch('Clinica San Jose', [place('Clínica San José')]), true);
});

test('acierta si el resto de la búsqueda está en la dirección', () => {
  assert.equal(hasGoodMatch('minisuper dolega', [place('Minisuper Ana', 'Dolega, Chiriquí')]), true);
});

test('no acierta si solo coincide el pueblo o no hay resultados', () => {
  assert.equal(hasGoodMatch('cafe ruiz boquete', [place('Boquete', 'Chiriquí, Panamá')]), false);
  assert.equal(hasGoodMatch('dolega', [place('Avenida Central', 'Dolega')]), false);
  assert.equal(hasGoodMatch('federal mall', []), false);
});
