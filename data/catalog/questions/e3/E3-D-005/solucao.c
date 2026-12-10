#include <stdio.h>
#include <string.h>

struct Pais {
    char nome[105];
    int ouro;
    int prata;
    int bronze;
};

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    struct Pais paises[505];
    for (int i = 0; i < n; i++) {
        if (scanf("%100s %d %d %d", paises[i].nome, &paises[i].ouro, &paises[i].prata, &paises[i].bronze) != 4) {
            return 0;
        }
    }
    for (int i = 0; i < n - 1; i++) {
        for (int j = 0; j < n - 1 - i; j++) {
            int trocar = 0;
            if (paises[j].ouro != paises[j + 1].ouro) {
                trocar = paises[j].ouro < paises[j + 1].ouro;
            } else if (paises[j].prata != paises[j + 1].prata) {
                trocar = paises[j].prata < paises[j + 1].prata;
            } else if (paises[j].bronze != paises[j + 1].bronze) {
                trocar = paises[j].bronze < paises[j + 1].bronze;
            } else {
                trocar = strcmp(paises[j].nome, paises[j + 1].nome) > 0;
            }
            if (trocar) {
                struct Pais tmp = paises[j];
                paises[j] = paises[j + 1];
                paises[j + 1] = tmp;
            }
        }
    }
    for (int i = 0; i < n; i++) {
        printf("%s %d %d %d\n", paises[i].nome, paises[i].ouro, paises[i].prata, paises[i].bronze);
    }
    return 0;
}
