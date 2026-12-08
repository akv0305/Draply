// Approximate neighborhood centroids for Hyderabad pincodes.
// Source: public India Post data + OpenStreetMap neighborhood references.
// Precision: ~1 km, sufficient for 30-min delivery radius math.

export const HYDERABAD_PINCODE_COORDS: Record<
  string,
  { lat: number; lng: number }
> = {
  "500001": { lat: 17.385, lng: 78.4867 }, // Secunderabad / Hyderabad GPO
  "500003": { lat: 17.4443, lng: 78.4718 }, // Begumpet
  "500016": { lat: 17.4474, lng: 78.4588 }, // Begumpet / Sanath Nagar
  "500018": { lat: 17.4535, lng: 78.4345 }, // Erragadda
  "500028": { lat: 17.4065, lng: 78.4556 }, // Khairatabad
  "500029": { lat: 17.3917, lng: 78.4747 }, // Nampally
  "500032": { lat: 17.4401, lng: 78.3489 }, // Gachibowli / Serilingampally
  "500033": { lat: 17.4239, lng: 78.408 }, // Jubilee Hills
  "500034": { lat: 17.4126, lng: 78.4382 }, // Banjara Hills
  "500035": { lat: 17.4237, lng: 78.4514 }, // Punjagutta
  "500036": { lat: 17.4049, lng: 78.5126 }, // Nallakunta
  "500038": { lat: 17.4411, lng: 78.4452 }, // SR Nagar
  "500044": { lat: 17.4915, lng: 78.3315 }, // Chanda Nagar
  "500049": { lat: 17.405, lng: 78.3822 }, // Manikonda
  "500050": { lat: 17.4849, lng: 78.4138 }, // Kukatpally
  "500056": { lat: 17.3645, lng: 78.5303 }, // Bhavani Nagar
  "500062": { lat: 17.3277, lng: 78.5617 }, // Vanasthalipuram
  "500068": { lat: 17.3449, lng: 78.5496 }, // LB Nagar
  "500070": { lat: 17.4019, lng: 78.4848 }, // Himayat Nagar
  "500072": { lat: 17.4832, lng: 78.3912 }, // KPHB / Kukatpally
  "500073": { lat: 17.433, lng: 78.43 }, // Yousufguda
  "500076": { lat: 17.41, lng: 78.55 }, // Habsiguda / Uppal
  "500081": { lat: 17.4484, lng: 78.3908 }, // Madhapur / Hitech City
  "500082": { lat: 17.419, lng: 78.458 }, // Somajiguda
  "500084": { lat: 17.4615, lng: 78.3669 }, // Kondapur
  "500085": { lat: 17.4949, lng: 78.3917 }, // JNTU / Kukatpally
  "500089": { lat: 17.3201, lng: 78.4034 }, // Rajendranagar
  "500090": { lat: 17.5036, lng: 78.3903 }, // Pragathi Nagar
  "500095": { lat: 17.41, lng: 78.57 }, // Boduppal
  "500096": { lat: 17.433, lng: 78.5577 }, // Mallapur / Nacharam
  "500100": { lat: 17.4969, lng: 78.3573 }, // Miyapur
  "500104": { lat: 17.485, lng: 78.355 }, // Serilingampally
};

export function getPincodeCoords(pincode: string): { lat: number; lng: number } {
  const hit = HYDERABAD_PINCODE_COORDS[pincode];
  if (hit) return hit;
  return { lat: 17.385, lng: 78.4867 }; // Hyderabad GPO fallback
}
