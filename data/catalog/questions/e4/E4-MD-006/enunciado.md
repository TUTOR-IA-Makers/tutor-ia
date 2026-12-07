Uma string numérica de comprimento `n` ($1 \le n \le 10^{15}$) é considerada boa se os dígitos nos índices pares (`0, 2, 4, ...`) forem pares (`0, 2, 4, 6, 8` — 5 opções) e os dígitos nos índices ímpares (`1, 3, 5, ...`) forem primos (`2, 3, 5, 7` — 4 opções).

Implemente duas funções:
- `long long mod_pow(long long base, long long exp, long long mod)`: calcula recursivamente $(\text{base}^{\text{exp}}) \bmod \text{mod}$ em tempo $O(\log \text{exp})$;
- `int count_good_numbers(long long n)`: utiliza `mod_pow` para calcular $(5^{\lceil n/2 \rceil} \cdot 4^{\lfloor n/2 \rfloor}) \bmod (10^9 + 7)$.

Na função `main`, leia `n`, invoque `count_good_numbers(n)` e imprima o resultado.
