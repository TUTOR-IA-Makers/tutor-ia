Considere a sequência de strings binárias definida por $S_1 = "0"$ e $S_i = S_{i-1} + "1" + \text{reverse}(\text{invert}(S_{i-1}))$ para $i > 1$, onde `invert(x)` troca cada `'0'` por `'1'` e vice-versa, e `reverse(x)` inverte a string.

Implemente uma função recursiva de divisão e conquista com a assinatura `char find_kth_bit(int n, int k)` ($1 \le n \le 20$, $1 \le k \le 2^n - 1$) que retorne o `k`-ésimo caractere (indexado a partir de `1`) de $S_n$ sem construir a string completa. Na função `main`, leia `n` e `k`, chame `find_kth_bit(n, k)` e imprima o caractere retornado.
