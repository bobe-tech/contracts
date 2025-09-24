# 📚 Руководство по деплою смарт-контрактов BOBE

## 📋 Содержание

1. [Подготовка](#подготовка)
2. [Настройка окружения](#настройка-окружения)
3. [Деплой в BSC Testnet](#деплой-в-bsc-testnet)
4. [Деплой в BSC Mainnet](#деплой-в-bsc-mainnet)
5. [Верификация контрактов](#верификация-контрактов)
6. [Передача прав владения](#передача-прав-владения)
7. [Проверка после деплоя](#проверка-после-деплоя)
8. [Устранение проблем](#устранение-проблем)

## 🎯 Подготовка

### Необходимые инструменты

- Node.js v16+ и npm
- Git
- Аккаунт на [BscScan](https://bscscan.com/)
- Аккаунт на [Safe](https://app.safe.global/)
- Минимум 0.1 BNB для testnet или 0.5 BNB для mainnet

### Установка зависимостей

```bash
git clone https://github.com/bobe-tech/contracts.git
cd bobe-contracts
npm install
```

### Компиляция контрактов

```bash
npm run compile
```

## ⚙️ Настройка окружения

### 1. Создание .env файла

```bash
cp .env.example .env
```

### 2. Настройка приватных ключей

⚠️ **ВАЖНО**: Используйте разные кошельки для testnet и mainnet!

```env
# Приватные ключи (БЕЗ префикса 0x)
TESTNET_DEPLOYER_PRIVATE_KEY="ваш_приватный_ключ_для_testnet"
MAINNET_DEPLOYER_PRIVATE_KEY=ваш_приватный_ключ_для_mainnet
```

### 3. Получение BscScan API ключа

1. Зарегистрируйтесь на https://bscscan.com/register
2. Перейдите в https://bscscan.com/myapikey
3. Создайте новый API ключ
4. Добавьте в .env:

```env
BSCSCAN_API_KEY="апи_ключ"
```

### 4. Создание Safe Multisig кошельков

Для каждой сети (testnet и mainnet) создайте 3 Safe кошелька:

1. **Admin Safe** - для управления контрактами
2. **Funding Safe** - для получения средств от продаж
3. **Announcer Safe** - для управления стейкинг кампаниями

Создание Safe:

1. Перейдите на https://app.safe.global/
2. Выберите сеть (BSC или BSC Testnet)
3. Создайте новый Safe
4. Добавьте владельцев и настройте пороги подписей
5. Сохраните адрес Safe

Добавьте адреса в .env:

```env
# BSC Testnet Safe адреса
TESTNET_ADMIN_MULTISIG="0x..."
TESTNET_FUNDING_MULTISIG="0x..."
TESTNET_ANNOUNCER_MULTISIG="0x..."

# BSC Mainnet Safe адреса
MAINNET_ADMIN_MULTISIG="0x..."
MAINNET_FUNDING_MULTISIG="0x..."
MAINNET_ANNOUNCER_MULTISIG="0x..."
```

### 5. Временные адреса для деплоя

На время деплоя используйте адрес деплоера:

```env
# Testnet - временно используем адрес деплоера
TESTNET_ADMIN_ADDRESS="0x..."
TESTNET_FUNDING_ADDRESS="0x..."
TESTNET_ANNOUNCER_ADDRESS="0x..."

# Mainnet - временно используем адрес деплоера
MAINNET_ADMIN_ADDRESS="адрес_вашего_деплоера"
MAINNET_FUNDING_ADDRESS="адрес_вашего_деплоера"
MAINNET_ANNOUNCER_ADDRESS="адрес_вашего_деплоера"
```

## 🚀 Деплой в BSC Testnet

### Шаг 1: Пополнение баланса

Получите тестовые BNB:

- https://testnet.bnbchain.org/faucet-smart

### Шаг 2: Деплой MockUSDT (только для testnet)

```bash
npm run deploy:mock-usdt:testnet
```

После деплоя обновите в .env:

```env
TESTNET_USDT_ADDRESS=адрес_из_консоли
```

### Шаг 3: Деплой основных контрактов

ВАЖНО: проверить сроки разморозки!

Можно деплоить по одному:

```bash
npm run deploy:token:testnet
npm run deploy:swap:testnet
npm run deploy:staking:testnet
npm run setup:testnet
```

Или все сразу:

```bash
npm run deploy:all:testnet
```

### Шаг 4: Проверка деплоя

Адреса контрактов сохраняются в `deployments/bscTestnet/deployed-addresses.json`

### Шаг 5: Верификация

```bash
npm run verify:all:testnet
```

### Шаг 6: Тестирование

Протестируйте все функции:

- Покупка токенов через SwapContract
- Стейкинг токенов
- Создание стейкинг кампании
- Claim наград

### Шаг 7: Передача прав

После успешного тестирования передайте права на Safe:

```bash
npm run transfer:all:testnet
```

## 🌟 Деплой в BSC Mainnet

⚠️ **ВАЖНО**: Деплойте в mainnet только после полного тестирования в testnet!

### Предварительная проверка

- [ ] Все функции протестированы в testnet
- [ ] Safe кошельки созданы и настроены
- [ ] Достаточный баланс BNB на деплоере (минимум 0.5 BNB)
- [ ] Все адреса в .env проверены
- [ ] Резервные копии приватных ключей сохранены
- [ ] Периоды разморозки токенов корректные

### Шаг 1: Деплой контрактов

```bash
npm run deploy:token:mainnet
npm run deploy:swap:mainnet
npm run deploy:staking:mainnet
npm run setup:mainnet
```

Или все сразу:

```bash
npm run deploy:all:mainnet
```

### Шаг 2: Верификация

```bash
npm run verify:all:mainnet
```

### Шаг 3: Финальное тестирование

Проведите минимальное тестирование с небольшими суммами.

### Шаг 4: Передача прав

```bash
npm run transfer:all:mainnet
```

## ✅ Верификация контрактов

### Автоматическая верификация

```bash
# Testnet
npm run verify:all:testnet

# Mainnet
npm run verify:all:mainnet
```

### Ручная верификация proxy контрактов

Если автоматическая верификация proxy не сработала:

1. Перейдите на BscScan
2. Найдите контракт по адресу
3. Нажмите "More Options" → "Is this a proxy?"
4. Следуйте инструкциям для верификации proxy

## 🔐 Передача прав владения

### Передача отдельных контрактов

```bash
# TokenContract
npm run transfer:token:testnet

# SwapContract
npm run transfer:swap:testnet

# StakingContract
npm run transfer:staking:testnet
```

### Передача всех контрактов

```bash
npm run transfer:all:testnet
```

## 🔍 Проверка после деплоя

### Проверочный чек-лист

- [ ] Все контракты деплоены и верифицированы
- [ ] TokenContract:
  - [ ] Total supply = 1,000,000,000 BOBE
  - [ ] Распределение: 80% liquidity, 12% marketing, 8% team
- [ ] SwapContract:
  - [ ] Установлен адрес USDT
  - [ ] Установлен BNB Price Feed
  - [ ] Установлен PancakeSwap Router
  - [ ] Получены токены BOBE для продажи
- [ ] StakingContract:
  - [ ] Установлены адреса токенов
  - [ ] Получены токены для наград
- [ ] Права переданы на Safe multisig

### Просмотр на BscScan

**Testnet**: https://testnet.bscscan.com/address/АДРЕС_КОНТРАКТА

**Mainnet**: https://bscscan.com/address/АДРЕС_КОНТРАКТА

## 🛠 Устранение проблем

### Ошибка: Insufficient funds

**Решение**: Пополните баланс деплоера BNB

### Ошибка: Contract already deployed

**Решение**: Контракт уже деплоен, проверьте `deployments/` директорию

### Ошибка: Verification failed

**Решение**:

1. Подождите 1-2 минуты после деплоя
2. Проверьте правильность API ключа
3. Попробуйте верифицировать вручную на BscScan

### Ошибка: Transaction failed

**Решение**:

1. Проверьте газовые настройки
2. Увеличьте gas price в hardhat.config.js
3. Проверьте баланс деплоера

## 📊 Структура деплоя

```
TokenContract (обычный контракт)
    ↓
    Передача токенов
    ↓
SwapContract (upgradeable proxy)
    ↓
StakingContract (upgradeable proxy)
    ↓
Настройка связей между контрактами
    ↓
Верификация на BscScan
    ↓
Передача прав на Safe
```

## 🔗 Полезные ссылки

- [BSC Testnet Faucet](https://testnet.bnbchain.org/faucet-smart)
- [BscScan Testnet](https://testnet.bscscan.com/)
- [BscScan Mainnet](https://bscscan.com/)
- [Safe App](https://app.safe.global/)
- [PancakeSwap Docs](https://developer.pancakeswap.finance/)
- [Chainlink Price Feeds](https://docs.chain.link/data-feeds/price-feeds/addresses)

## 📞 Поддержка

При возникновении проблем создайте issue в репозитории: https://github.com/bobe-tech/contracts/issues
