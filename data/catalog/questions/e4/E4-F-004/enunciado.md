Dada uma série em que os três primeiros termos são `a`, `b` e `c` e cada termo subsequente é a soma dos três termos imediatamente anteriores ($S(n) = S(n-1) + S(n-2) + S(n-3)$ para $n > 3$), implemente uma função recursiva com a assinatura `int find_nth_term(int n, int a, int b, int c)` que retorne o $n$-ésimo termo da série ($1 \le n \le 20$).

Na função `main`, leia `n` na primeira linha e `a`, `b`, `c` na segunda linha, invoque `find_nth_term(n, a, b, c)` e imprima o resultado.
