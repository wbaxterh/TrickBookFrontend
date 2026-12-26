import { nearbyBounds, nearbyPicks } from '../nearby';

const center = { latitude: 0, longitude: 0 };
const pin = { ...center, name: 'Park', _id: 'a', imageURL: 'https://example.org/a' };
test('distance excludes the corners of the search box, invalid pins and repeated photos', () => {
  const picks = nearbyPicks(
    [
      pin,
      { ...pin, _id: 'duplicate' },
      { ...pin, latitude: 0.3, longitude: 0.3, imageURL: 'https://example.org/far' },
      { ...pin, imageURL: null },
      { ...pin, latitude: NaN, imageURL: 'https://example.org/invalid' },
    ],
    center,
    [],
  );
  expect(picks.map((p) => p._id)).toEqual(['a']);
});
test('a nearby park matching the rider ranks ahead of an unrelated pin', () => {
  const best = {
    ...pin,
    _id: 'b',
    category: 'park',
    sportTypes: ['bmx'],
    latitude: 0.1,
    rating: 4.8,
    imageURL: 'https://example.org/b',
  };
  const picks = nearbyPicks([pin, best], center, ['bmx']);
  expect(picks[0]._id).toBe('b');
  expect(picks[0].miles).toBeCloseTo(6.91, 2);
});
test('nearby includes both sides of the international date line', () => {
  const origin = { ...center, longitude: 179.9 };
  const bounds = nearbyBounds(origin);
  expect(bounds.minLng).toBeGreaterThan(bounds.maxLng);
  expect(nearbyPicks([{ ...pin, longitude: -179.9 }], origin, [])[0].miles).toBeCloseTo(13.82, 2);
});
