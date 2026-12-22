/** Normalises a typed vehicle number, e.g. "rj19gk7259" -> "RJ-19-GK-7259". */
export const formatVehicleNumber = (val: string) => {
  if (!val) return val;
  const stripped = val.toUpperCase().replace(/[^A-Z0-9]/g, "");

  const standardRegex = /^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{1,4})$/;
  const bhRegex = /^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/;
  const tempRegex = /^(TEMP[A-Z0-9]+|T[A-Z0-9]+)$/;

  if (standardRegex.test(stripped)) {
    return stripped.replace(standardRegex, "$1-$2-$3-$4");
  } else if (bhRegex.test(stripped)) {
    return stripped.replace(bhRegex, "$1-$2-$3-$4");
  } else if (tempRegex.test(stripped)) {
    return val.toUpperCase();
  }

  return val.toUpperCase();
};
