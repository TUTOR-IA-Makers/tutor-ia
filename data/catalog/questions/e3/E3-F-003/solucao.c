#include <stdio.h>
#include <string.h>

int main(void) {
    char s[105];
    char t[105];
    if (scanf("%100s %100s", s, t) != 2) {
        return 0;
    }
    size_t len_s = strlen(s);
    size_t len_t = strlen(t);
    if (len_s != len_t) {
        printf("NO\n");
        return 0;
    }
    int igual = 1;
    for (size_t i = 0; i < len_s; i++) {
        if (s[i] != t[len_s - 1 - i]) {
            igual = 0;
        }
    }
    if (igual) {
        printf("YES\n");
    } else {
        printf("NO\n");
    }
    return 0;
}
