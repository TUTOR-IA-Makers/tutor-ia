#include <stdio.h>

int is_power_of_two(int n) {
    if (n == 1) {
        return 1;
    }
    if (n <= 0 || n % 2 != 0) {
        return 0;
    }
    return is_power_of_two(n / 2);
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    printf("%s\n", is_power_of_two(n) ? "true" : "false");
    return 0;
}
