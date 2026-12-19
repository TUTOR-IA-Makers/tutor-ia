#include <stdio.h>

int menor(int a, int b) {
    return a < b ? a : b;
}

int main(void) {
    int a, b;
    if (scanf("%d %d", &a, &b) != 2) {
        return 0;
    }
    printf("%d\n", menor(a, b));
    return 0;
}
