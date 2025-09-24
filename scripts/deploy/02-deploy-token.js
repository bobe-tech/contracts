const { ethers } = require("hardhat");
const { saveDeployment, isDeployed } = require("../utils/deployments");
const { 
  logDeploymentInfo, 
  checkDeployerBalance, 
  waitForConfirmations,
  verifyContractDeployed,
  getDeploymentBlock,
  isValidAddress
} = require("../utils/helpers");
const { getConfig } = require("../utils/config");

async function main() {
  console.log("\n🚀 Starting TokenContract Deployment...\n");
  
  // Получаем деплоера и сеть
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const config = getConfig(network);
  
  // Логируем информацию о деплое
  logDeploymentInfo(network, deployer);
  
  // Проверяем баланс
  await checkDeployerBalance(deployer, network);
  
  // Проверяем не деплоен ли уже контракт
  if (isDeployed(network, "TokenContract")) {
    console.log("⚠️  TokenContract already deployed. Skipping...");
    return;
  }
  
  // Получаем адрес admin (временно используем деплоера)
  const adminAddress = config.adminAddress || deployer.address;
  
  if (!isValidAddress(adminAddress)) {
    throw new Error(`Invalid admin address: ${adminAddress}`);
  }
  
  console.log(`👤 Admin address (temporary): ${adminAddress}`);
  console.log(`   (Will be transferred to Safe later: ${config.adminMultisig})`);
  
  try {
    // Деплоим TokenContract
    console.log("\n📝 Deploying TokenContract...");
    const TokenContract = await ethers.getContractFactory("TokenContract");
    const tokenContract = await TokenContract.deploy(adminAddress);
    
    console.log(`⏳ Transaction hash: ${tokenContract.deploymentTransaction().hash}`);
    
    // Ждем подтверждений
    await waitForConfirmations(tokenContract.deploymentTransaction(), config.confirmations);
    
    const tokenAddress = await tokenContract.getAddress();
    console.log(`✅ TokenContract deployed at: ${tokenAddress}`);
    
    // Проверяем что контракт деплоен
    await verifyContractDeployed(tokenAddress, "TokenContract");
    
    // Получаем блок деплоя
    const blockNumber = await getDeploymentBlock(tokenContract.deploymentTransaction().hash);
    
    // Сохраняем адрес
    saveDeployment(network, "TokenContract", tokenAddress, {
      blockNumber,
      transactionHash: tokenContract.deploymentTransaction().hash,
      deployer: deployer.address,
      constructorArgs: [adminAddress]
    });
    
    // Проверяем параметры контракта
    console.log("\n📊 Verifying contract parameters...");
    const name = await tokenContract.name();
    const symbol = await tokenContract.symbol();
    const totalSupply = await tokenContract.totalSupply();
    const owner = await tokenContract.owner();
    const contractBalance = await tokenContract.balanceOf(tokenAddress);
    
    console.log(`   Name: ${name}`);
    console.log(`   Symbol: ${symbol}`);
    console.log(`   Total Supply: ${ethers.formatEther(totalSupply)} ${symbol}`);
    console.log(`   Owner: ${owner}`);
    console.log(`   Contract Balance: ${ethers.formatEther(contractBalance)} ${symbol}`);
    
    // Проверяем распределение токенов
    const liquiditySupply = await tokenContract.liquiditySupply();
    const marketingSupply = await tokenContract.marketingSupply();
    const teamSupply = await tokenContract.teamSupply();
    
    console.log("\n💰 Token Distribution:");
    console.log(`   Liquidity: ${ethers.formatEther(liquiditySupply)} ${symbol} (80%)`);
    console.log(`   Marketing: ${ethers.formatEther(marketingSupply)} ${symbol} (12%)`);
    console.log(`   Team: ${ethers.formatEther(teamSupply)} ${symbol} (8%)`);
    
    console.log("\n" + "=".repeat(50));
    console.log("✅ TokenContract deployment completed successfully!");
    console.log(`📍 Address: ${tokenAddress}`);
    console.log(`👤 Owner: ${owner}`);
    console.log("⚠️  Remember to transfer tokens to SwapContract and StakingContract!");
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