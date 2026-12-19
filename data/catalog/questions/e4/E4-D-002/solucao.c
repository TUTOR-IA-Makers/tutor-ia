#include <stdio.h>

int hanoi(int n) {
    if (n == 1) {
        return 1;
    }
    return 2 * hanoi(n - 1) + 1;
}

int main(void) {
    int n;
    int teste = 1;
    while (scanf("%d", &n) == 1 && n != 0) {
        printf("Teste %d\n%d\n\n", teste++, hanoi(n));
    }
    return 0;
}
