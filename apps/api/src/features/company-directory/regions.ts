/**
 * Names of the regions people look for by name (CR-195), in the countries
 * whose addresses use short codes. Elsewhere a region is known by its code
 * and its biggest towns.
 */
const NAMES: Readonly<Record<string, string>> = {
  US: "AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DC District of Columbia,DE Delaware,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming",
  CA: "AB Alberta,BC British Columbia,MB Manitoba,NB New Brunswick,NL Newfoundland and Labrador,NS Nova Scotia,NT Northwest Territories,NU Nunavut,ON Ontario,PE Prince Edward Island,QC Quebec,SK Saskatchewan,YT Yukon",
  AU: "ACT Australian Capital Territory,NSW New South Wales,NT Northern Territory,QLD Queensland,SA South Australia,TAS Tasmania,VIC Victoria,WA Western Australia",
  GB: "ENG England,NIR Northern Ireland,SCT Scotland,WLS Wales",
};

const BY_COUNTRY = new Map(
  Object.entries(NAMES).map(([country, names]) => [
    country,
    new Map(
      names.split(",").map((each) => {
        const space = each.indexOf(" ");
        return [each.slice(0, space), each.slice(space + 1)] as const;
      }),
    ),
  ]),
);

export const regionName = (country: string, code: string): string | null =>
  BY_COUNTRY.get(country)?.get(code) ?? null;
