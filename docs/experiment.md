# How much does the choice of Kc matter?

Keep the weather fixed and change only the vegetation observation used to derive the coefficient. This isolates a model assumption. It cannot establish which coefficient is more accurate.

## Worked example

The [41 archived point observations](../web/cumra-2025.json) for Cumra_3 give a last NDVI of 0.554 on 24 September and a seasonal maximum of 0.704 on 3 August 2025. The preview combines them with an illustrative week of 33.5 mm reference ET and 12.0 mm rainfall. The weather week is synthetic. This is a sensitivity check using historical coefficients, with no predictive accuracy claim.

| Input | Inferred Kc | Weekly ETc (mm) | Rainfall minus ETc (mm) |
| --- | ---: | ---: | ---: |
| Last observation | 0.7925 | 26.55 | −14.55 |
| Seasonal maximum | 0.9800 | 32.83 | −20.83 |

The difference is 33.5 × (0.9800 − 0.7925) = 6.28125 mm. Rainfall cancels because it is the same in both scenarios. The seasonal peak may describe a different growth stage. The result measures sensitivity to the input choice. Reporting it as saved irrigation water would require independent evidence.

## Owner's field notes

For a reproducible follow-up, use a single historical week. Retain only public or anonymized records.

1. Record the week, time zone, weather source and seven daily values. Save the observation dates, quality filters, crop and growth stage if known.
2. State which observation you would have chosen at the start of the week and why. Flag any future observation that was unavailable on that date.
3. Calculate the first day by hand. Include units. Compare with the app and investigate rounding or missing-data differences.
4. Record what changed between scenarios, what evidence might favor one and what cannot be inferred. Distinguish a sensitivity check from a comparison against independent field observations.
