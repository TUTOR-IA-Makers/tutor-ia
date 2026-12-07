#include <stdio.h>

int is_power_of_three(int n) {
    if (n == 1) {
        return 1;
    }
    if (n <= 0 || n % 3 != 0) {
        return 0;
    }
    return is_power_of_three(n / 3);
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    printf("%s\n", is_power_of_three(n) ? "true" : "false");
    return 0;
}
