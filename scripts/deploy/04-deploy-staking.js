const { ethers, upgrades } = require("hardhat");
const { saveProxyImplementation, isDeployed } = require("../utils/deployments");
const {
  logDeploymentInfo,
  checkDeployerBalance,
  waitForConfirmations,
  verifyContractDeployed,
  isValidAddress
} = require("../utils/helpers");
const { getConfig } = require("../utils/config");

async function main() {
  console.log("\n🚀 Starting StakingContract Deployment...\n");

  // Получаем деплоера и сеть
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const config = getConfig(network);

  // Логируем информацию о деплое
  logDeploymentInfo(network, deployer);

  // Проверяем баланс
  await checkDeployerBalance(deployer, network);

  // Проверяем не деплоен ли уже контракт
  if (isDeployed(network, "StakingContract")) {
    console.log("⚠️  StakingContract already deployed. Skipping...");
    return;
  }

  // Получаем адреса для инициализации
  const adminAddress = config.adminAddress || deployer.address;
  const announcerAddress = config.announcerAddress || deployer.address;

  if (!isValidAddress(adminAddress) || !isValidAddress(announcerAddress)) {
    throw new Error("Invalid admin or announcer address");
  }

  console.log(`👤 Admin address (temporary): ${adminAddress}`);
  console.log(`   (Will be transferred to Safe later: ${config.adminMultisig})`);
  console.log(`📢 Announcer address (temporary): ${announcerAddress}`);
  console.log(`   (Will be transferred to Safe later: ${config.announcerMultisig})`);

  try {
    // Деплоим StakingContract через upgradeable proxy
    console.log("\n📝 Deploying StakingContract (upgradeable)...");
    const StakingContract = await ethers.getContractFactory("StakingContract");

    const stakingContract = await upgrades.deployProxy(
      StakingContract,
      [adminAddress, announcerAddress],
      {
        initializer: "initialize",
        kind: "transparent"
      }
    );

    console.log(`⏳ Waiting for deployment...`);
    await stakingContract.waitForDeployment();

    const stakingAddress = await stakingContract.getAddress();
    console.log(`✅ StakingContract proxy deployed at: ${stakingAddress}`);

    // Получаем адрес implementation
    const implementationAddress = await upgrades.erc1967.getImplementationAddress(stakingAddress);
    console.log(`📄 Implementation deployed at: ${implementationAddress}`);

    // Проверяем что контракт деплоен
    await verifyContractDeployed(stakingAddress, "StakingContract Proxy");
    await verifyContractDeployed(implementationAddress, "StakingContract Implementation");

    // Получаем адрес ProxyAdmin
    const proxyAdminAddress = await upgrades.erc1967.getAdminAddress(stakingAddress);
    console.log(`🔐 ProxyAdmin: ${proxyAdminAddress}`);

    // Сохраняем адреса с ProxyAdmin
    saveProxyImplementation(network, "StakingContract", stakingAddress, implementationAddress, proxyAdminAddress);

    // Проверяем параметры контракта
    console.log("\n📊 Verifying contract parameters...");

    const campaignDuration = await stakingContract.campaignDuration();
    const unstakePeriod = await stakingContract.unstakePeriod();

    const hasAdminRole = await stakingContract.hasRole(
      await stakingContract.DEFAULT_ADMIN_ROLE(),
      adminAddress
    );

    const hasAnnouncerRole = await stakingContract.hasRole(
      await stakingContract.ANNOUNCER_ROLE(),
      announcerAddress
    );

    console.log(`   Campaign Duration: ${Number(campaignDuration) / 3600} hours`);
    console.log(`   Unstake Period: ${Number(unstakePeriod) / 86400} days`);
    console.log(`   Admin has DEFAULT_ADMIN_ROLE: ${hasAdminRole}`);
    console.log(`   Announcer has ANNOUNCER_ROLE: ${hasAnnouncerRole}`);

    // Проверяем что токены еще не установлены
    const stakingToken = await stakingContract.stakingToken();
    const rewardsToken = await stakingContract.rewardsToken();

    console.log("\n🪙 Token Configuration:");
    console.log(`   Staking Token: ${stakingToken === ethers.ZeroAddress ? "Not set" : stakingToken}`);
    console.log(`   Rewards Token: ${rewardsToken === ethers.ZeroAddress ? "Not set" : rewardsToken}`);

    console.log("\n" + "=".repeat(50));
    console.log("✅ StakingContract deployment completed successfully!");
    console.log(`📍 Proxy Address: ${stakingAddress}`);
    console.log(`📄 Implementation: ${implementationAddress}`);
    console.log("⚠️  Remember to:");
    console.log("   1. Set token addresses (staking and rewards)");
    console.log("   2. Deposit rewards tokens");
    console.log("   3. Transfer roles to Safe multisig");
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