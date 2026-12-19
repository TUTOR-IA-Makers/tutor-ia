#include <stdio.h>
#include <string.h>

int main(void) {
    char a[105], b[105];
    if (scanf("%100s %100s", a, b) != 2) {
        return 0;
    }
    size_t len = strlen(a);
    for (size_t i = 0; i < len; i++) {
        char ca = a[i] >= 'A' && a[i] <= 'Z' ? (char)(a[i] + ('a' - 'A')) : a[i];
        char cb = b[i] >= 'A' && b[i] <= 'Z' ? (char)(b[i] + ('a' - 'A')) : b[i];
        if (ca < cb) {
            printf("-1\n");
            return 0;
        }
        if (ca > cb) {
            printf("1\n");
            return 0;
        }
    }
    printf("0\n");
    return 0;
}
