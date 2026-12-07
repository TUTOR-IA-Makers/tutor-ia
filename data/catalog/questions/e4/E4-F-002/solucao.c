#include <stdio.h>

void update(int *a, int *b) {
    int soma = *a + *b;
    int diff = *a >= *b ? *a - *b : *b - *a;
    *a = soma;
    *b = diff;
}

int main(void) {
    int a, b;
    if (scanf("%d %d", &a, &b) != 2) {
        return 0;
    }
    update(&a, &b);
    printf("%d\n%d\n", a, b);
    return 0;
}
