Dado um vetor de inteiros `nums` de tamanho `numsSize` ($2 \le \text{numsSize} \le 1000$), implemente três funções:
- `int menor_vetor(const int nums[], int n)`: retorna o menor valor do vetor;
- `int maior_vetor(const int nums[], int n)`: retorna o maior valor do vetor;
- `int mdc(int a, int b)`: retorna recursivamente o máximo divisor comum entre `a` e `b`;
- `int find_gcd(const int nums[], int numsSize)`: compõe as três funções acima para retornar o MDC entre o menor e o maior elemento de `nums`.

Na função `main`, leia `n` e os `n` inteiros, chame `find_gcd(nums, n)` e imprima o resultado.
