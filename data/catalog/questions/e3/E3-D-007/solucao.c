#include <stdio.h>
#include <string.h>

struct Produto {
    char nome[55];
    double preco;
};

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    struct Produto catalogo[1005];
    for (int tc = 0; tc < n; tc++) {
        int m;
        if (scanf("%d", &m) != 1) {
            return 0;
        }
        for (int i = 0; i < m; i++) {
            if (scanf("%50s %lf", catalogo[i].nome, &catalogo[i].preco) != 2) {
                return 0;
            }
        }
        int p;
        if (scanf("%d", &p) != 1) {
            return 0;
        }
        double total = 0.0;
        char item[55];
        int qtd;
        for (int i = 0; i < p; i++) {
            if (scanf("%50s %d", item, &qtd) != 2) {
                return 0;
            }
            for (const struct Produto *ptr = catalogo; ptr < catalogo + m; ptr++) {
                if (strcmp(ptr->nome, item) == 0) {
                    total += ptr->preco * qtd;
                    break;
                }
            }
        }
        printf("R$ %.2f\n", total);
    }
    return 0;
}
