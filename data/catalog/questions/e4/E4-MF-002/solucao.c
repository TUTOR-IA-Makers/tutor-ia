#include <stdio.h>

int max_of_four(int a, int b, int c, int d) {
    int m1 = a > b ? a : b;
    int m2 = c > d ? c : d;
    return m1 > m2 ? m1 : m2;
}

int main(void) {
    int a, b, c, d;
    if (scanf("%d %d %d %d", &a, &b, &c, &d) != 4) {
        return 0;
    }
    printf("%d\n", max_of_four(a, b, c, d));
    return 0;
}
