Às vezes, algumas palavras como `localization` ou `internationalization` são tão longas que escrevê-las muitas vezes em um texto torna-se cansativo.

Vamos considerar uma palavra longa demais se o seu comprimento for estritamente maior que 10 caracteres. Todas as palavras longas demais devem ser substituídas por uma abreviação especial: escrevemos a primeira e a última letra da palavra e, entre elas, escrevemos o número de letras existentes entre a primeira e a última letra (em sistema decimal e sem zeros à esquerda). Assim, `localization` será escrita como `l10n` e `internationalization` será escrita como `i18n`.

Escreva um programa em C que leia um inteiro `n` ($1 \le n \le 100$) e, nas `n` linhas seguintes, uma palavra por linha (composta apenas por letras latinas minúsculas, de 1 a 100 caracteres), imprimindo para cada palavra a sua abreviação (se tiver mais de 10 caracteres) ou a própria palavra inalterada.
