export const rentalHome = '/real-estate/rentals';
export const rentalPaths = {
  overview: rentalHome+'/overview',
  register: rentalHome+'/register',
  units: '/real-estate/properties',
  parties: '/real-estate/rentals/contacts',
  contracts: '/real-estate/contracts',
  receipts: '/real-estate/rentals/receipts',
  cash: '/real-estate/rentals/cash',
  statements: '/real-estate/rentals/statements',
  opening: '/real-estate/rentals/opening',
};

export function rentalSection(path) {
  const clean=path.replace(/\/+$/, '').toLowerCase();
  if (clean===rentalHome) return 'home';
  return Object.keys(rentalPaths).find(key=>rentalPaths[key]===clean);
}
