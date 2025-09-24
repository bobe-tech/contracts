const { ethers } = require("hardhat");
const { getConfig } = require("./config");

/**
 * Задержка в миллисекундах
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Ожидание подтверждений транзакции
 */
async function waitForConfirmations(tx, confirmations = 2) {
  console.log(`⏳ Waiting for ${confirmations} confirmations...`);
  await tx.wait(confirmations);
  console.log(`✅ Transaction confirmed`);
}

/**
 * Форматирование адреса для логов
 */
function formatAddress(address) {
  if (!address) return "N/A";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

/**
 * Проверка что адрес валидный
 */
function isValidAddress(address) {
  try {
    ethers.getAddress(address);
    return true;
  } catch {
    return false;
  }
}

/**
 * Получение текущего газового прайса
 */
async function getGasPrice(network) {
  const config = getConfig(network);
  const provider = ethers.provider;
  
  try {
    const gasPrice = await provider.getFeeData();
    console.log(`📊 Current gas price: ${ethers.formatUnits(gasPrice.gasPrice, "gwei")} gwei`);
    return gasPrice.gasPrice;
  } catch (error) {
    console.log(`⚠️  Using default gas price: ${ethers.formatUnits(config.gasPrice, "gwei")} gwei`);
    return BigInt(config.gasPrice);
  }
}

/**
 * Проверка баланса деплоера
 */
async function checkDeployerBalance(deployer, network) {
  const balance = await ethers.provider.getBalance(deployer.address);
  const balanceInBNB = ethers.formatEther(balance);
  
  console.log(`💰 Deployer balance: ${balanceInBNB} BNB`);
  
  if (balance < ethers.parseEther("0.01")) {
    throw new Error(`Insufficient balance for deployment. Need at least 0.01 BNB, have ${balanceInBNB} BNB`);
  }
  
  return balance;
}

/**
 * Логирование информации о деплое
 */
function logDeploymentInfo(network, deployer) {
  const config = getConfig(network);
  
  console.log("\n" + "=".repeat(50));
  console.log("📋 DEPLOYMENT INFORMATION");
  console.log("=".repeat(50));
  console.log(`Network: ${network.name}`);
  console.log(`Chain ID: ${config.chainId}`);
  console.log(`Deployer: ${deployer.address}`);
  console.log(`RPC URL: ${config.rpcUrl ? "✅ Configured" : "❌ Not configured"}`);
  console.log("=".repeat(50) + "\n");
}

/**
 * Проверка что контракт деплоится по правильному адресу
 */
async function verifyContractDeployed(address, contractName) {
  const code = await ethers.provider.getCode(address);
  
  if (code === "0x") {
    throw new Error(`Contract ${contractName} not deployed at ${address}`);
  }
  
  console.log(`✅ Contract ${contractName} verified at ${address}`);
  return true;
}

/**
 * Получение блока деплоя
 */
async function getDeploymentBlock(txHash) {
  const tx = await ethers.provider.getTransaction(txHash);
  const receipt = await tx.wait();
  return receipt.blockNumber;
}

/**
 * Парсинг ошибок транзакций
 */
function parseTransactionError(error) {
  if (error.reason) {
    return `Transaction failed: ${error.reason}`;
  }
  
  if (error.error?.message) {
    return `Transaction failed: ${error.error.message}`;
  }
  
  return `Transaction failed: ${error.message || error}`;
}

/**
 * Безопасное выполнение транзакции с retry
 */
async function safeExecuteTransaction(fn, retries = 3, delayMs = 5000) {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (error) {
      console.log(`⚠️  Attempt ${i + 1} failed: ${parseTransactionError(error)}`);
      
      if (i === retries - 1) {
        throw error;
      }
      
      console.log(`⏳ Waiting ${delayMs / 1000} seconds before retry...`);
      await delay(delayMs);
    }
  }
}

/**
 * Вывод результатов деплоя
 */
function printDeploymentSummary(contracts) {
  console.log("\n" + "=".repeat(50));
  console.log("📊 DEPLOYMENT SUMMARY");
  console.log("=".repeat(50));
  
  for (const [name, address] of Object.entries(contracts)) {
    console.log(`${name}: ${address}`);
  }
  
  console.log("=".repeat(50) + "\n");
}

module.exports = {
  delay,
  waitForConfirmations,
  formatAddress,
  isValidAddress,
  getGasPrice,
  checkDeployerBalance,
  logDeploymentInfo,
  verifyContractDeployed,
  getDeploymentBlock,
  parseTransactionError,
  safeExecuteTransaction,
  printDeploymentSummary
};