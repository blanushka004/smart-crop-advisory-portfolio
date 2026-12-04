/** State/UT identity is independent of reference availability. Districts remain free text. */
export const indiaRegions = ['Andaman and Nicobar Islands','Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chandigarh','Chhattisgarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Lakshadweep','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal'] as const;
const aliases: Record<string,string> = { orissa:'Odisha', uttaranchal:'Uttarakhand', pondicherry:'Puducherry', 'nct of delhi':'Delhi', 'new delhi':'Delhi', 'andaman & nicobar islands':'Andaman and Nicobar Islands', 'jammu & kashmir':'Jammu and Kashmir', maharastra:'Maharashtra', chattisgarh:'Chhattisgarh' };
export function resolveIndiaRegion(input?: string) {
 const text=input?.trim() ?? '';
 const canonical=indiaRegions.find(s=>s.toLowerCase()===text.toLowerCase()) ?? aliases[text.toLowerCase()];
 return { originalInput:text, canonical:canonical ?? null, aliasResolved:!!canonical && canonical!==text };
}
// Kerala DES 2023-24 district annex. Suggestions are not district cost coverage.
export const districtSuggestions:Record<string,readonly string[]>={Kerala:['Thiruvananthapuram','Kollam','Pathanamthitta','Alappuzha','Kottayam','Idukki','Ernakulam','Thrissur','Palakkad','Malappuram','Kozhikode','Wayanad','Kannur','Kasaragod']};
