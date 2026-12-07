#include <stdio.h>
#include <stdlib.h>

struct Laptop {
    int preco;
    int qualidade;
};

int cmp_laptop(const void *a, const void *b) {
    const struct Laptop *la = (const struct Laptop *)a;
    const struct Laptop *lb = (const struct Laptop *)b;
    if (la->preco != lb->preco) {
        return (la->preco > lb->preco) - (la->preco < lb->preco);
    }
    return (la->qualidade > lb->qualidade) - (la->qualidade < lb->qualidade);
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    struct Laptop *lista = malloc((size_t)n * sizeof(*lista));
    if (lista == NULL) {
        return 0;
    }
    for (struct Laptop *p = lista; p < lista + n; p++) {
        if (scanf("%d %d", &p->preco, &p->qualidade) != 2) {
            free(lista);
            return 0;
        }
    }
    qsort(lista, (size_t)n, sizeof(*lista), cmp_laptop);
    int happy = 0;
    int max_qual = lista[0].qualidade;
    int preco_atual = lista[0].preco;
    int max_anteriores = -1;
    for (const struct Laptop *p = lista; p < lista + n; p++) {
        if (p->preco > preco_atual) {
            if (max_qual > max_anteriores) {
                max_anteriores = max_qual;
            }
            preco_atual = p->preco;
            max_qual = p->qualidade;
        } else if (p->qualidade > max_qual) {
            max_qual = p->qualidade;
        }
        if (max_anteriores != -1 && p->qualidade < max_anteriores) {
            happy = 1;
            break;
        }
    }
    free(lista);
    if (happy) {
        printf("Happy Alex\n");
    } else {
        printf("Poor Alex\n");
    }
    return 0;
}
