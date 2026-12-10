John McCarthy definiu uma função recursiva chamada `f91` que recebe um inteiro positivo `N` e retorna um inteiro positivo definido por:
- Se $N \le 100$, então $f91(N) = f91(f91(N + 11))$;
- Se $N \ge 101$, então $f91(N) = N - 10$.

Implemente a função recursiva `int f91(int n)`. Na função `main`, leia vários inteiros positivos `N` ($1 \le N \le 1000000$) até encontrar `N = 0` (que encerra a entrada sem ser processado) e imprima `f91(N) = X` para cada caso.
