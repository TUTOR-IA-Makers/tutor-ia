#include <stdio.h>
#include <string.h>

int eh_alfanumerico(char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9');
}

char para_minusculo(char c) {
    if (c >= 'A' && c <= 'Z') {
        return (char)(c + ('a' - 'A'));
    }
    return c;
}

int is_palindrome(const char *s) {
    int esq = 0;
    int dir = (int)strlen(s) - 1;
    while (esq < dir) {
        while (esq < dir && !eh_alfanumerico(s[esq])) {
            esq++;
        }
        while (esq < dir && !eh_alfanumerico(s[dir])) {
            dir--;
        }
        if (para_minusculo(s[esq]) != para_minusculo(s[dir])) {
            return 0;
        }
        esq++;
        dir--;
    }
    return 1;
}

int main(void) {
    char s[1005];
    if (fgets(s, sizeof(s), stdin) == NULL) {
        return 0;
    }
    size_t len = strlen(s);
    if (len > 0 && s[len - 1] == '\n') {
        s[len - 1] = '\0';
    }
    printf("%s\n", is_palindrome(s) ? "true" : "false");
    return 0;
}
