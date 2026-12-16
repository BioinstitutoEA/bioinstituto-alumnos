"use client";

import { useMemo, useState } from "react";
import { getCountries, getCountryCallingCode, isPossiblePhoneNumber, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

/** Primero los países más comunes entre los alumnos; luego todos en orden alfabético. */
const FAVORITES: CountryCode[] = ["MX", "US", "CA", "ES", "CO", "AR", "CL", "PE", "EC", "GT", "VE", "BO", "UY", "PY", "CR", "PA", "DO", "SV", "HN", "NI", "PR", "CU"];

const flag = (cc: string) => String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

let names: Intl.DisplayNames | null = null;
const countryName = (cc: string) => {
  try {
    names ??= new Intl.DisplayNames(["es"], { type: "region" });
    return names.of(cc) ?? cc;
  } catch {
    return cc;
  }
};

/** Separa un teléfono guardado ("+52 5512345678") en país y número. Sin prefijo se asume el país por defecto. */
function split(value: string, fallback: CountryCode): { country: CountryCode; national: string } {
  const v = value.trim();
  if (v.startsWith("+")) {
    const p = parsePhoneNumberFromString(v);
    if (p?.country) return { country: p.country, national: String(p.nationalNumber) };
    if (p) {
      // Prefijo compartido (p. ej. +1) sin país exacto: el primero que use ese prefijo.
      const cc = getCountries().find((c) => getCountryCallingCode(c) === p.countryCallingCode);
      if (cc) return { country: cc, national: String(p.nationalNumber) };
    }
  }
  return { country: fallback, national: v.replace(/^\+/, "") };
}

/**
 * Teléfono / WhatsApp con selector de país y su prefijo (México +52 por defecto).
 * Se envía en `name` como "+52 5512345678".
 */
export function PhoneInput({
  name = "phone",
  id,
  defaultValue,
  defaultCountry = "MX",
  required,
}: {
  name?: string;
  id?: string;
  defaultValue?: string | null;
  defaultCountry?: string | null;
  required?: boolean;
}) {
  const fallback = (getCountries() as string[]).includes(String(defaultCountry ?? "").toUpperCase())
    ? (String(defaultCountry).toUpperCase() as CountryCode)
    : "MX";
  const initial = useMemo(() => split(defaultValue ?? "", fallback), [defaultValue, fallback]);
  const [country, setCountry] = useState<CountryCode>(initial.country);
  const [national, setNational] = useState(initial.national);

  const options = useMemo(() => {
    const all = getCountries().map((cc) => ({ cc, label: `${flag(cc)} ${countryName(cc)} (+${getCountryCallingCode(cc)})`, name: countryName(cc) }));
    const fav = FAVORITES.map((cc) => all.find((o) => o.cc === cc)!).filter(Boolean);
    const rest = all.filter((o) => !FAVORITES.includes(o.cc)).sort((a, b) => a.name.localeCompare(b.name, "es"));
    return { fav, rest };
  }, []);

  const digits = national.replace(/\D/g, "");
  const code = getCountryCallingCode(country);
  const full = digits ? `+${code} ${digits}` : "";
  const doubtful = digits.length > 0 && !isPossiblePhoneNumber(`+${code}${digits}`);

  const onNumber = (raw: string) => {
    // Si pegan el número con prefijo internacional (+52…, 0052…), se separa solo.
    const v = raw.trim().replace(/^00/, "+");
    if (v.startsWith("+") && v.replace(/\D/g, "").length > 4) {
      const p = split(v, country);
      setCountry(p.country);
      setNational(p.national);
      return;
    }
    setNational(raw);
  };

  return (
    <div>
      <div className="flex gap-2">
        <select
          aria-label="País del teléfono"
          className="input w-auto max-w-[45%] shrink-0 pr-7"
          value={country}
          onChange={(e) => setCountry(e.target.value as CountryCode)}
        >
          <optgroup label="Más comunes">
            {options.fav.map((o) => (
              <option key={o.cc} value={o.cc}>{o.label}</option>
            ))}
          </optgroup>
          <optgroup label="Todos los países">
            {options.rest.map((o) => (
              <option key={o.cc} value={o.cc}>{o.label}</option>
            ))}
          </optgroup>
        </select>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          className="input min-w-0 flex-1"
          value={national}
          onChange={(e) => onNumber(e.target.value)}
          placeholder={country === "MX" ? "10 dígitos, p. ej. 55 1234 5678" : "Número sin el prefijo"}
          required={required}
        />
      </div>
      <input type="hidden" name={name} value={full} />
      {doubtful && <p className="mt-1 text-xs text-amber-700">Revisa el número: no parece completo para {countryName(country)} (+{code}).</p>}
    </div>
  );
}
