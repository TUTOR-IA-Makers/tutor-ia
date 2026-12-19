#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct Camiseta {
    char nome[105];
    char cor[15];
    char tamanho;
};

int main(void) {
    int n;
    int primeiro_caso = 1;
    while (scanf("%d", &n) == 1 && n != 0) {
        int ch = getchar();
        while (ch != '\n' && ch != EOF) {
            ch = getchar();
        }
        struct Camiseta *lista = malloc((size_t)n * sizeof(*lista));
        if (lista == NULL) {
            return 0;
        }
        for (struct Camiseta *p = lista; p < lista + n; p++) {
            if (fgets(p->nome, sizeof(p->nome), stdin) == NULL) {
                free(lista);
                return 0;
            }
            p->nome[strcspn(p->nome, "\r\n")] = '\0';
            if (scanf("%14s %c", p->cor, &p->tamanho) != 2) {
                free(lista);
                return 0;
            }
            ch = getchar();
            while (ch != '\n' && ch != EOF) {
                ch = getchar();
            }
        }
        for (int i = 0; i < n - 1; i++) {
            for (struct Camiseta *p = lista; p < lista + n - 1 - i; p++) {
                int trocar = 0;
                int cmp_cor = strcmp(p->cor, (p + 1)->cor);
                if (cmp_cor != 0) {
                    trocar = cmp_cor > 0;
                } else if (p->tamanho != (p + 1)->tamanho) {
                    trocar = p->tamanho < (p + 1)->tamanho;
                } else {
                    trocar = strcmp(p->nome, (p + 1)->nome) > 0;
                }
                if (trocar) {
                    struct Camiseta tmp = *p;
                    *p = *(p + 1);
                    *(p + 1) = tmp;
                }
            }
        }
        if (!primeiro_caso) {
            printf("\n");
        }
        primeiro_caso = 0;
        for (const struct Camiseta *p = lista; p < lista + n; p++) {
            printf("%s %c %s\n", p->cor, p->tamanho, p->nome);
        }
        free(lista);
    }
    return 0;
}
