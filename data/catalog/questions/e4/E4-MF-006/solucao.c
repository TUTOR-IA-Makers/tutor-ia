#include <stdio.h>

int smallest_even_multiple(int n) {
    return n % 2 == 0 ? n : n * 2;
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    printf("%d\n", smallest_even_multiple(n));
    return 0;
}
