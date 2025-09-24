const { ethers } = require("hardhat");
const { getDeployedAddress, updateDeployment } = require("../utils/deployments");
const { 
  logDeploymentInfo,
  waitForConfirmations,
  isValidAddress
} = require("../utils/helpers");
const { getConfig } = require("../utils/config");

async function main() {
  console.log("\n🔧 Starting Contract Setup...\n");
  
  // Получаем деплоера и сеть
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const config = getConfig(network);
  
  // Логируем информацию
  logDeploymentInfo(network, deployer);
  
  try {
    // Загружаем адреса контрактов
    console.log("📋 Loading deployed contracts...");
    
    const tokenAddress = getDeployedAddress(network, "TokenContract");
    const swapAddress = getDeployedAddress(network, "SwapContract");
    const stakingAddress = getDeployedAddress(network, "StakingContract");
    
    console.log(`   TokenContract: ${tokenAddress}`);
    console.log(`   SwapContract: ${swapAddress}`);
    console.log(`   StakingContract: ${stakingAddress}`);
    
    // Подключаемся к контрактам
    const TokenContract = await ethers.getContractFactory("TokenContract");
    const tokenContract = TokenContract.attach(tokenAddress);
    
    const SwapContract = await ethers.getContractFactory("SwapContract");
    const swapContract = SwapContract.attach(swapAddress);
    
    const StakingContract = await ethers.getContractFactory("StakingContract");
    const stakingContract = StakingContract.attach(stakingAddress);
    
    // 1. Настраиваем SwapContract
    console.log("\n1️⃣ Configuring SwapContract...");
    
    // Устанавливаем USDT адрес если еще не установлен
    const currentUsdtAddress = await swapContract.usdtAddress();
    if (currentUsdtAddress === ethers.ZeroAddress) {
      if (config.usdtAddress && isValidAddress(config.usdtAddress)) {
        console.log(`   Setting USDT address: ${config.usdtAddress}`);
        const setUsdtTx = await swapContract.setUsdtAddress(config.usdtAddress);
        await waitForConfirmations(setUsdtTx, 1);
        console.log(`   ✅ USDT address set`);
      } else {
        console.log(`   ❌ USDT address not configured. Please set it in .env`);
        process.exit(1);
      }
    } else {
      console.log(`   ✅ USDT already set: ${currentUsdtAddress}`);
    }
    
    // Устанавливаем адрес главного токена
    const currentMainToken = await swapContract.mainTokenAddress();
    if (currentMainToken === ethers.ZeroAddress) {
      // Сначала переводим токены на SwapContract (10% от liquiditySupply для продажи)
      const liquiditySupply = await tokenContract.liquiditySupply();
      const swapAllocation = liquiditySupply * 10n / 100n; // 10% от liquidity (80 млн BOBE)
      
      console.log(`   Transferring ${ethers.formatEther(swapAllocation)} BOBE to SwapContract...`);
      const transferTx1 = await tokenContract.transferLiquidity(swapAddress, swapAllocation);
      await waitForConfirmations(transferTx1, 1);
      console.log(`   ✅ Tokens transferred`);
      
      // Проверяем баланс
      const swapBalance = await tokenContract.balanceOf(swapAddress);
      console.log(`   SwapContract balance: ${ethers.formatEther(swapBalance)} BOBE`);
      
      // Устанавливаем адрес токена
      console.log(`   Setting main token address: ${tokenAddress}`);
      const setTokenTx = await swapContract.setMainTokenAddress(tokenAddress);
      await waitForConfirmations(setTokenTx, 1);
      console.log(`   ✅ Main token address set`);
    } else {
      console.log(`   ⚠️  Main token already set: ${currentMainToken}`);
    }
    
    // 2. Устанавливаем адреса токенов в StakingContract
    console.log("\n2️⃣ Setting token addresses in StakingContract...");
    
    const currentStakingToken = await stakingContract.stakingToken();
    const currentRewardsToken = await stakingContract.rewardsToken();
    
    if (currentStakingToken === ethers.ZeroAddress || currentRewardsToken === ethers.ZeroAddress) {
      // Получаем адрес USDT из конфигурации
      const usdtAddress = config.usdtAddress;
      
      if (!usdtAddress || !isValidAddress(usdtAddress)) {
        console.log(`   ❌ USDT address not configured. Please set it in .env`);
        process.exit(1);
      }
      
      console.log(`   Setting staking token (BOBE): ${tokenAddress}`);
      console.log(`   Setting rewards token (USDT): ${usdtAddress}`);
      
      const setTokensTx = await stakingContract.setTokenAddresses(tokenAddress, usdtAddress);
      await waitForConfirmations(setTokensTx, 1);
      console.log(`   ✅ Token addresses set`);
      
      // Проверяем баланс USDT на StakingContract
      const UsdtContract = await ethers.getContractAt("IERC20", usdtAddress);
      const usdtBalance = await UsdtContract.balanceOf(stakingAddress);
      console.log(`   StakingContract USDT balance: ${ethers.formatEther(usdtBalance)} USDT`);
      
      if (usdtBalance == 0n) {
        console.log(`   ⚠️  No USDT in StakingContract for rewards`);
        console.log(`      You need to manually deposit USDT for staking rewards`);
      }
    } else {
      console.log(`   ⚠️  Tokens already set:`);
      console.log(`      Staking: ${currentStakingToken}`);
      console.log(`      Rewards: ${currentRewardsToken}`);
    }
    
    // 3. Проверяем финальную конфигурацию
    console.log("\n3️⃣ Verifying final configuration...");
    
    // Проверяем SwapContract
    const mainTokenAddress = await swapContract.mainTokenAddress();
    const swapBalance = await tokenContract.balanceOf(swapAddress);
    console.log("\n   SwapContract:");
    console.log(`      Main Token: ${mainTokenAddress}`);
    console.log(`      BOBE Balance: ${ethers.formatEther(swapBalance)}`);
    
    // Проверяем StakingContract - перечитываем актуальные значения
    const stakingToken = await stakingContract.stakingToken();
    const rewardsToken = await stakingContract.rewardsToken();
    const deposited = await stakingContract.deposited();
    
    // Проверяем балансы USDT для наград
    let usdtBalance = 0n;
    if (rewardsToken !== ethers.ZeroAddress) {
      const UsdtContract = await ethers.getContractAt("IERC20", rewardsToken);
      usdtBalance = await UsdtContract.balanceOf(stakingAddress);
    }
    
    console.log("\n   StakingContract:");
    console.log(`      Staking Token (BOBE): ${stakingToken}`);
    console.log(`      Rewards Token (USDT): ${rewardsToken}`);
    console.log(`      USDT Balance: ${ethers.formatEther(usdtBalance)} USDT`);
    console.log(`      Deposited Rewards: ${ethers.formatEther(deposited)} USDT`);
    
    // Проверяем остаток токенов в TokenContract
    const remainingInContract = await tokenContract.balanceOf(tokenAddress);
    const liquidityLeft = await tokenContract.liquidityLeft();
    const marketingLeft = await tokenContract.marketingLeft();
    const teamLeft = await tokenContract.teamLeft();
    
    console.log("\n   TokenContract:");
    console.log(`      Contract Balance: ${ethers.formatEther(remainingInContract)} BOBE`);
    console.log(`      Liquidity Left: ${ethers.formatEther(liquidityLeft)} BOBE`);
    console.log(`      Marketing Left: ${ethers.formatEther(marketingLeft)} BOBE`);
    console.log(`      Team Left: ${ethers.formatEther(teamLeft)} BOBE`);
    
    // Обновляем информацию о деплое
    updateDeployment(network, "SwapContract", { mainTokenAddress, setupCompleted: true });
    updateDeployment(network, "StakingContract", { stakingToken, rewardsToken, setupCompleted: true });
    
    console.log("\n" + "=".repeat(50));
    console.log("✅ Contract setup completed successfully!");
    console.log("⚠️  Next steps:");
    console.log("   1. Deposit USDT to StakingContract for rewards");
    console.log("   2. Test all contract functions");
    console.log("   3. Verify contracts on BscScan");
    console.log("   4. Transfer ownership to Safe multisig");
    console.log("=".repeat(50) + "\n");
    
  } catch (error) {
    console.error("❌ Setup failed:", error);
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