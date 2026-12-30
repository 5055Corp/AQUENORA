// Cities sellers can pick from (they can also type their own town). Biggest/most common first.
import type { CountryId } from './data';

export const CITIES: Record<CountryId, string[]> = {
  NG: [
    'Lagos', 'Abuja', 'Ibadan', 'Port Harcourt', 'Kano', 'Benin City', 'Enugu', 'Abeokuta', 'Onitsha', 'Owerri',
    'Kaduna', 'Ilorin', 'Jos', 'Warri', 'Uyo', 'Calabar', 'Akure', 'Asaba', 'Aba', 'Osogbo',
    'Ado-Ekiti', 'Ikeja', 'Lekki', 'Ikorodu', 'Ota', 'Sagamu', 'Ijebu-Ode', 'Ogbomosho', 'Ile-Ife', 'Ilesa',
    'Awka', 'Nnewi', 'Abakaliki', 'Umuahia', 'Yenagoa', 'Makurdi', 'Lafia', 'Lokoja', 'Minna', 'Sokoto',
    'Zaria', 'Katsina', 'Bauchi', 'Gombe', 'Yola', 'Maiduguri', 'Damaturu', 'Jalingo', 'Dutse', 'Birnin Kebbi',
    'Gusau', 'Suleja', 'Nsukka', 'Sapele', 'Ugep', 'Eket', 'Okene', 'Offa', 'Iseyin', 'Oyo',
  ],
  GH: ['Accra', 'Kumasi', 'Tema', 'Takoradi', 'Cape Coast', 'Tamale', 'Koforidua', 'Ho', 'Sunyani', 'Kasoa', 'Obuasi', 'Techiman', 'Wa', 'Bolgatanga', 'Madina', 'Ashaiman'],
  ZA: ['Johannesburg', 'Cape Town', 'Durban', 'Pretoria', 'Soweto', 'Port Elizabeth (Gqeberha)', 'Bloemfontein', 'East London', 'Polokwane', 'Nelspruit (Mbombela)', 'Pietermaritzburg', 'Kimberley', 'Rustenburg', 'Sandton', 'Midrand', 'Centurion', 'Stellenbosch', 'George'],
  CI: ['Abidjan', 'Yamoussoukro', 'Bouaké', 'Daloa', 'San-Pédro', 'Korhogo', 'Man', 'Gagnoa', 'Grand-Bassam', 'Divo', 'Abengourou'],
  SN: ['Dakar', 'Thiès', 'Touba', 'Saint-Louis', 'Kaolack', 'Ziguinchor', 'Mbour', 'Rufisque', 'Diourbel', 'Louga', 'Tambacounda', 'Pikine'],
  KE: ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret', 'Thika', 'Malindi', 'Kitale', 'Nyeri', 'Machakos', 'Meru', 'Kakamega', 'Naivasha', 'Ruiru', 'Kikuyu', 'Kiambu'],
  UG: ['Kampala', 'Entebbe', 'Jinja', 'Mbarara', 'Gulu', 'Mukono', 'Wakiso', 'Masaka', 'Mbale', 'Fort Portal', 'Lira', 'Arua', 'Kasese', 'Hoima', 'Soroti'],
  TZ: ['Dar es Salaam', 'Arusha', 'Dodoma', 'Mwanza', 'Zanzibar City', 'Mbeya', 'Morogoro', 'Tanga', 'Moshi', 'Tabora', 'Iringa', 'Kigoma', 'Mtwara', 'Musoma'],
  RW: ['Kigali', 'Huye (Butare)', 'Musanze', 'Rubavu (Gisenyi)', 'Muhanga', 'Rusizi', 'Nyagatare', 'Rwamagana', 'Kayonza', 'Karongi'],
  CM: ['Douala', 'Yaoundé', 'Bamenda', 'Bafoussam', 'Garoua', 'Maroua', 'Ngaoundéré', 'Buea', 'Limbe', 'Kribi', 'Bertoua', 'Ebolowa', 'Kumba'],
  ZM: ['Lusaka', 'Kitwe', 'Ndola', 'Livingstone', 'Kabwe', 'Chingola', 'Mufulira', 'Luanshya', 'Chipata', 'Kasama', 'Solwezi', 'Mazabuka'],
  MW: ['Lilongwe', 'Blantyre', 'Mzuzu', 'Zomba', 'Kasungu', 'Mangochi', 'Karonga', 'Salima', 'Nkhotakota', 'Liwonde', 'Dedza'],
  // Sellers abroad type their own city.
  DI: ['London', 'Manchester', 'Birmingham', 'Houston', 'Atlanta', 'New York', 'Washington DC', 'Toronto', 'Paris', 'Dublin', 'Dubai', 'Johannesburg'],
};

/** Cities matching what's typed (starts-with first), at most `max`. */
export function suggestCities(country: CountryId, typed: string, max = 8): string[] {
  const list = CITIES[country] ?? [];
  const q = typed.trim().toLowerCase();
  if (!q) return list.slice(0, max);
  const starts = list.filter(c => c.toLowerCase().startsWith(q));
  const has = list.filter(c => !starts.includes(c) && c.toLowerCase().includes(q));
  return [...starts, ...has].slice(0, max);
}

/** tidy("  ibadan ") -> "Ibadan"; matches the list's spelling when it's a known city. */
export function tidyCity(country: CountryId, typed: string): string {
  const t = typed.replace(/\s+/g, ' ').trim().slice(0, 60);
  const known = (CITIES[country] ?? []).find(c => c.toLowerCase() === t.toLowerCase());
  return known ?? t.replace(/\b\p{Ll}/gu, ch => ch.toUpperCase());
}

/** "Ibadan, Nigeria"; just the country without a city; "Diaspora" country shows only the city. */
export function placeText(city: string | null | undefined, countryName: string): string {
  return city ? (countryName ? `${city}, ${countryName}` : city) : countryName;
}
