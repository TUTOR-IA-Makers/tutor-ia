#include <stdio.h>
#include <stdlib.h>

int cmp_asc(const void *a, const void *b) {
    int va = *(const int *)a;
    int vb = *(const int *)b;
    return (va > vb) - (va < vb);
}

int cmp_desc(const void *a, const void *b) {
    int va = *(const int *)a;
    int vb = *(const int *)b;
    return (vb > va) - (vb < va);
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    int *pares = malloc((size_t)n * sizeof(*pares));
    int *impares = malloc((size_t)n * sizeof(*impares));
    if (pares == NULL || impares == NULL) {
        free(pares);
        free(impares);
        return 0;
    }
    int qtd_pares = 0;
    int qtd_impares = 0;
    for (int i = 0; i < n; i++) {
        int v;
        if (scanf("%d", &v) != 1) {
            free(pares);
            free(impares);
            return 0;
        }
        if (v % 2 == 0) {
            *(pares + qtd_pares) = v;
            qtd_pares++;
        } else {
            *(impares + qtd_impares) = v;
            qtd_impares++;
        }
    }
    qsort(pares, (size_t)qtd_pares, sizeof(*pares), cmp_asc);
    qsort(impares, (size_t)qtd_impares, sizeof(*impares), cmp_desc);
    for (const int *p = pares; p < pares + qtd_pares; p++) {
        printf("%d\n", *p);
    }
    for (const int *p = impares; p < impares + qtd_impares; p++) {
        printf("%d\n", *p);
    }
    free(pares);
    free(impares);
    return 0;
}
