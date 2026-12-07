#include <stdio.h>

char find_kth_bit(int n, int k) {
    if (n == 1) {
        return '0';
    }
    int meio = 1 << (n - 1);
    if (k == meio) {
        return '1';
    }
    if (k < meio) {
        return find_kth_bit(n - 1, k);
    }
    char espelho = find_kth_bit(n - 1, 2 * meio - k);
    return espelho == '0' ? '1' : '0';
}

int main(void) {
    int n, k;
    if (scanf("%d %d", &n, &k) != 2) {
        return 0;
    }
    printf("%c\n", find_kth_bit(n, k));
    return 0;
}
