const { ethers } = require("hardhat");
const { saveDeployment, isDeployed } = require("../utils/deployments");
const { 
  logDeploymentInfo, 
  checkDeployerBalance, 
  waitForConfirmations,
  verifyContractDeployed,
  getDeploymentBlock
} = require("../utils/helpers");
const { getConfig } = require("../utils/config");

async function main() {
  console.log("\n🚀 Starting MockUSDT Deployment (Testnet Only)...\n");
  
  // Получаем деплоера и сеть
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  
  // Проверяем что это testnet
  if (network.name !== "bscTestnet" && network.chainId !== 97n) {
    console.log("❌ MockUSDT can only be deployed on BSC Testnet!");
    process.exit(1);
  }
  
  // Логируем информацию о деплое
  logDeploymentInfo(network, deployer);
  
  // Проверяем баланс
  await checkDeployerBalance(deployer, network);
  
  // Проверяем не деплоен ли уже контракт
  if (isDeployed(network, "MockUSDT")) {
    console.log("⚠️  MockUSDT already deployed. Skipping...");
    return;
  }
  
  try {
    // Деплоим MockUSDT
    console.log("📝 Deploying MockUSDT...");
    const MockUSDT = await ethers.getContractFactory("MockUSDT");
    const mockUsdt = await MockUSDT.deploy();
    
    console.log(`⏳ Transaction hash: ${mockUsdt.deploymentTransaction().hash}`);
    
    // Ждем подтверждений
    const config = getConfig(network);
    await waitForConfirmations(mockUsdt.deploymentTransaction(), config.confirmations);
    
    const mockUsdtAddress = await mockUsdt.getAddress();
    console.log(`✅ MockUSDT deployed at: ${mockUsdtAddress}`);
    
    // Проверяем что контракт деплоен
    await verifyContractDeployed(mockUsdtAddress, "MockUSDT");
    
    // Получаем блок деплоя
    const blockNumber = await getDeploymentBlock(mockUsdt.deploymentTransaction().hash);
    
    // Сохраняем адрес
    saveDeployment(network, "MockUSDT", mockUsdtAddress, {
      blockNumber,
      transactionHash: mockUsdt.deploymentTransaction().hash,
      deployer: deployer.address
    });
    
    // Проверяем начальный баланс
    const deployerBalance = await mockUsdt.balanceOf(deployer.address);
    console.log(`💰 Deployer USDT balance: ${ethers.formatEther(deployerBalance)} USDT`);
    
    // Показываем конфигурацию крана
    console.log("\n🚰 Faucet Configuration:");
    const faucetConfig = await mockUsdt.getFaucetConfig();
    console.log(`  • Amount per claim: ${ethers.formatEther(faucetConfig.amount)} USDT`);
    console.log(`  • Cooldown period: ${faucetConfig.cooldownHours} hours`);
    console.log(`  • Max claims per address: ${faucetConfig.maxClaims}`);
    console.log(`  • Max total per address: ${ethers.formatEther(faucetConfig.amount * faucetConfig.maxClaims)} USDT`);
    console.log("\n📝 Faucet features:");
    console.log("  • Users can claim tokens once per day");
    console.log("  • All parameters are configurable by owner");
    console.log("  • Tracks claim history per address");
    
    console.log("\n" + "=".repeat(50));
    console.log("✅ MockUSDT deployment completed successfully!");
    console.log(`📍 Address: ${mockUsdtAddress}`);
    console.log("⚠️  Remember to update TESTNET_USDT_ADDRESS in .env file!");
    console.log("=".repeat(50) + "\n");
    
  } catch (error) {
    console.error("❌ Deployment failed:", error);
    process.exit(1);
  }
}

// Запуск скрипта
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });